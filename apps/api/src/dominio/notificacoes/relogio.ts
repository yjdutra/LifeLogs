import type { RemetenteDePush } from "../../lib/fcm.js";
import { prisma } from "../../lib/prisma.js";
import { excecaoDoBanco, itemDoBanco } from "../agenda/api.js";
import { itensNaJanela } from "../agenda/repositorio.js";
import { deData, paraData } from "../banco/index.js";
import type { DataCivil } from "../datas/index.js";
import { entregar, type Registro } from "./envio.js";
import {
  diasDaJanela,
  type ItemComLembrete,
  janelaDaVolta,
  lembretesQueVencem,
  temLembrete,
  textoDoLembrete,
  urlDoItem,
} from "./lembretes.js";

/**
 * O relógio dos lembretes. Cada instância da API (o Railway pode ter duas) roda uma
 * volta por minuto; a janela vai da volta anterior até agora, com no máximo
 * `ATRASO_MAXIMO_MS` de atraso. Quem decide é o banco, não a memória: antes de enviar,
 * a volta grava a linha em `notificacoes_enviadas` (UNIQUE item + data + tipo); se a
 * linha já existe, outra instância (ou outra volta) já enviou e esta pula.
 */

/** Linhas de dedupe mais velhas que isto saem (só servem dentro da janela). */
const GUARDA_DO_DEDUPE_MS = 30 * 86_400_000;
const INTERVALO_DA_PODA_MS = 3_600_000;

export interface ResumoDaVolta {
  de: Date;
  ate: Date;
  /** Lembretes que venceram na janela (todas as contas). */
  devidos: number;
  enviados: number;
  /** Já tinham sido enviados (outra instância ou volta): pulados. */
  jaEnviados: number;
  /** Sem FCM configurado: só registrados no log. */
  naoEnviados: number;
  desativados: number;
  falhas: number;
}

/** Uma volta sobre a janela `(de, ate]`. `ate` é o "agora" do relógio. */
export async function rodarVoltaDeLembretes(
  de: Date,
  ate: Date,
  remetente: RemetenteDePush | null,
  log: Registro,
): Promise<ResumoDaVolta> {
  const resumo: ResumoDaVolta = {
    de,
    ate,
    devidos: 0,
    enviados: 0,
    jaEnviados: 0,
    naoEnviados: 0,
    desativados: 0,
    falhas: 0,
  };
  if (ate.getTime() <= de.getTime()) return resumo;

  // Só contas com aparelho ativo: sem aparelho, não há a quem avisar.
  const usuarios = await prisma.usuario.findMany({
    where: { dispositivos: { some: { ativo: true } } },
    select: { id: true, fuso: true },
  });

  for (const usuario of usuarios) {
    const dias = diasDaJanela(de, ate, usuario.fuso);
    const linhas = await itensNaJanela(prisma, usuario.id, dias.de, dias.ate);
    const itens = linhas
      .map((l) => ({ item: itemDoBanco(l), excecoes: l.excecoes.map(excecaoDoBanco) }))
      .filter((i) => temLembrete(i.item, i.excecoes));
    if (itens.length === 0) continue;

    // 1ª passada sem registros; depois, só os registros dos candidatos.
    const sem: ItemComLembrete[] = itens.map((i) => ({ ...i, registradas: new Set() }));
    const candidatos = lembretesQueVencem(sem, usuario.fuso, de, ate);
    if (candidatos.length === 0) continue;
    const registros = await prisma.registroDeOcorrencia.findMany({
      where: {
        itemId: { in: [...new Set(candidatos.map((c) => c.itemId))] },
        dataOcorrencia: { in: [...new Set(candidatos.map((c) => c.dataOriginal))].map(paraData) },
      },
      select: { itemId: true, dataOcorrencia: true },
    });
    const registradas = new Map<string, Set<DataCivil>>();
    for (const r of registros) {
      const conjunto = registradas.get(r.itemId) ?? new Set<DataCivil>();
      conjunto.add(deData(r.dataOcorrencia));
      registradas.set(r.itemId, conjunto);
    }
    const devidos = lembretesQueVencem(
      itens.map((i) => ({ ...i, registradas: registradas.get(i.item.id) ?? new Set() })),
      usuario.fuso,
      de,
      ate,
    );

    for (const l of devidos) {
      resumo.devidos++;
      const onde = { itemId: l.itemId, dataOriginal: l.dataOriginal };
      if (!remetente) {
        resumo.naoEnviados++;
        log.warn(onde, "lembrete venceu, mas o FCM não está configurado: não enviado");
        continue;
      }
      try {
        // Reserva antes de enviar: conflito = outra instância já enviou.
        const { count } = await prisma.notificacaoEnviada.createMany({
          data: [
            {
              usuarioId: usuario.id,
              itemId: l.itemId,
              dataOriginal: paraData(l.dataOriginal),
              tipo: "lembrete",
              enviadoEm: ate,
            },
          ],
          skipDuplicates: true,
        });
        if (count === 0) {
          resumo.jaEnviados++;
          continue;
        }
        const aparelhos = await prisma.dispositivoPush.findMany({
          where: { usuarioId: usuario.id, ativo: true },
          select: { id: true, token: true },
        });
        const { titulo, corpo } = textoDoLembrete(l, ate, usuario.fuso);
        const r = await entregar(
          aparelhos,
          {
            titulo,
            corpo,
            dados: {
              kind: "reminder",
              url: urlDoItem(l.itemId, l.dataOriginal),
              itemId: l.itemId,
              originalDate: l.dataOriginal,
              date: l.data,
            },
          },
          remetente,
        );
        resumo.enviados += r.enviados;
        resumo.desativados += r.desativados;
        resumo.falhas += r.falhas;
        log.info(
          { ...onde, aparelhos: aparelhos.length, enviados: r.enviados, desativados: r.desativados, falhas: r.detalhes },
          "lembrete enviado",
        );
      } catch (erro) {
        // Item apagado no meio da volta (FK) ou banco instável: este lembrete, não a volta.
        resumo.falhas++;
        log.error({ ...onde, err: erro }, "falha ao enviar lembrete");
      }
    }
  }
  return resumo;
}

/**
 * Estado de uma instância: a última volta e a poda. Duas instâncias = dois objetos; o
 * banco (UNIQUE) é quem evita o envio dobrado.
 */
export class RelogioDeLembretes {
  private ultimaVolta: Date | null = null;
  private ultimaPoda = 0;
  private rodando = false;

  constructor(
    private readonly remetente: RemetenteDePush | null,
    private readonly log: Registro,
  ) {}

  /** Uma volta em `agora`. Se a anterior ainda roda, pula (devolve null). */
  async volta(agora: Date): Promise<ResumoDaVolta | null> {
    if (this.rodando) return null;
    this.rodando = true;
    try {
      const { de, ate } = janelaDaVolta(this.ultimaVolta, agora);
      const resumo = await rodarVoltaDeLembretes(de, ate, this.remetente, this.log);
      // Só avança depois de dar certo: banco fora numa volta, a próxima cobre (até o limite).
      this.ultimaVolta = agora;
      if (agora.getTime() - this.ultimaPoda >= INTERVALO_DA_PODA_MS) {
        await prisma.notificacaoEnviada.deleteMany({
          where: { enviadoEm: { lt: new Date(agora.getTime() - GUARDA_DO_DEDUPE_MS) } },
        });
        this.ultimaPoda = agora.getTime();
      }
      return resumo;
    } finally {
      this.rodando = false;
    }
  }
}

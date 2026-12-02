import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";

import { exemploDoDia } from "@/dados/exemplo";
import type { Dados, Habito, StatusDoItem } from "@/dados/tipos";
import { haptico } from "@/lib/haptico";
import { useRelogio } from "@/lib/relogio";
import { PONTOS_DO_NIVEL } from "@/logica/dificuldade";
import type { NivelDificuldade } from "@/tema/tokens";
import { useFeedback } from "@/ui/Feedback";

import { chaveDoToque, derivar, ESTADO_LOCAL_VAZIO, type EstadoLocal, type RegistroAvulsoLocal } from "./otimista";

/**
 * Estado das telas nesta entrega: dados de exemplo + toques locais em memória.
 * Quando houver API, `base` vem dela (com cache) e cada ação vira uma chamada; o
 * desfazer otimista continua igual (tirar o toque local).
 *
 * O dia vem do relógio (fuso do usuário, lib/relogio.ts). Na virada do dia a base é
 * carregada de novo para o dia novo; os toques locais são por ocorrência (item + dia),
 * então os de ontem não aparecem hoje.
 */

/** Avulso aguardando a descrição de uma linha ("corri 30 min"), §3.5. */
export interface AvulsoParaDescrever {
  id: string;
  habitoNome: string;
  pontos: number;
  descricao?: string;
}

interface ValorDados {
  dados: Dados;
  habito: (id: string) => Habito | undefined;
  /** Devolve `true` se o status mudou (um 2º toque igual não muda nada nem repete o efeito). */
  definirStatus: (itemId: string, status: StatusDoItem) => boolean;
  registrarAvulso: (habitoId: string, nivel: NivelDificuldade) => void;
  avulsoParaDescrever: AvulsoParaDescrever | null;
  descreverAvulso: (texto: string) => void;
  fecharDescricao: () => void;
}

const ContextoDados = createContext<ValorDados | null>(null);

/** Fonte da base por dia. Hoje é o exemplo; com a API, o carregamento do dia. */
const carregarDia = (hoje: string) => exemploDoDia(hoje, 0);

export function DadosProvider({ children, base: baseFixa }: { children: ReactNode; base?: Dados }) {
  const feedback = useFeedback();
  // Com `base` fixa (testes), o relógio fica desligado e os dados valem como vieram.
  const relogio = useRelogio(!baseFixa);
  const base = useMemo(() => baseFixa ?? carregarDia(relogio.data), [baseFixa, relogio.data]);
  const [local, setLocal] = useState<EstadoLocal>(ESTADO_LOCAL_VAZIO);
  const atual = useRef(local);
  /** Celebração da meta: uma vez por hábito por dia (desfazer e refazer não repete). Chave "dia:hábito". */
  const celebrados = useRef(new Set<string>());
  const [descrevendo, setDescrevendo] = useState<string | null>(null);

  const aplicar = useCallback(
    (proximo: EstadoLocal) => {
      const antes = derivar(base, atual.current);
      const depois = derivar(base, proximo);
      atual.current = proximo;
      setLocal(proximo);
      return { antes, depois };
    },
    [base],
  );

  /** Ofensiva mantida (nível 1) e meta batida (nível 2), §8.3 e §8.4: lidas dos campos de estado. */
  const comemorar = useCallback(
    (antes: Dados, depois: Dados) => {
      for (const h of depois.habitos) {
        const a = antes.habitos.find((x) => x.id === h.id);
        if (!a) continue;
        if (!a.ofensiva.mantidaHoje && h.ofensiva.mantidaHoje) {
          haptico.sucesso();
          const d = h.ofensiva.dias;
          feedback.toast(`Ofensiva mantida · ${d} ${d === 1 ? "dia" : "dias"} em ${h.nome}`);
        }
        const chave = `${depois.hoje}:${h.id}`;
        if (!a.bateuMeta && h.bateuMeta && !celebrados.current.has(chave)) {
          celebrados.current.add(chave);
          haptico.sucesso();
          feedback.celebrar({
            titulo: `Meta batida em ${h.nome}!`,
            texto: `Semana: ${h.semana.diasComMeta} de ${h.semana.diasAtivos}`,
            mascote: h.mascote,
          });
        }
      }
    },
    [feedback],
  );

  const statusLocal = useCallback(
    (itemId: string, status: StatusDoItem): EstadoLocal => {
      const s = { ...atual.current.status };
      const chave = chaveDoToque(itemId, base.hoje);
      const original = base.itens.find((i) => i.id === itemId)?.status;
      if (status === original) delete s[chave];
      else s[chave] = status;
      return { ...atual.current, status: s };
    },
    [base],
  );

  const definirStatus = useCallback(
    (itemId: string, status: StatusDoItem) => {
      const item = derivar(base, atual.current).itens.find((i) => i.id === itemId);
      if (!item) return false;
      const anterior = item.status;
      // Toque repetido (ex.: duplo, com closure velha): sem efeito e sem um "Desfazer" que voltaria ao mesmo status.
      if (anterior === status) return false;
      const { antes, depois } = aplicar(statusLocal(itemId, status));
      haptico.leve();
      comemorar(antes, depois);
      if (status === "concluida" || status === "fui" || status === "naoFui") {
        const texto = status === "concluida" ? "Concluído" : status === "fui" ? "Fui" : "Não fui";
        feedback.snackbar(texto, {
          texto: "Desfazer",
          aoTocar: () => aplicar(statusLocal(itemId, anterior)),
        });
      }
      return true;
    },
    [aplicar, base, comemorar, feedback, statusLocal],
  );

  const registrarAvulso = useCallback(
    (habitoId: string, nivel: NivelDificuldade) => {
      const h = base.habitos.find((x) => x.id === habitoId);
      if (!h) return;
      const id = `avulso-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const pontos = PONTOS_DO_NIVEL[nivel];
      const registro: RegistroAvulsoLocal = { id, data: base.hoje, habitoId, nivel, pontos };
      const { antes, depois } = aplicar({ ...atual.current, avulsos: [...atual.current.avulsos, registro] });
      haptico.leve();
      comemorar(antes, depois);
      // §3.5: "+2 em Saúde · Adicionar descrição · Desfazer"
      feedback.snackbar(
        `+${pontos} em ${h.nome}`,
        {
          texto: "Desfazer",
          aoTocar: () =>
            aplicar({ ...atual.current, avulsos: atual.current.avulsos.filter((a) => a.id !== id) }),
        },
        { texto: "Adicionar descrição", aoTocar: () => setDescrevendo(id) },
      );
    },
    [aplicar, base, comemorar, feedback],
  );

  const descreverAvulso = useCallback(
    (texto: string) => {
      const id = descrevendo;
      setDescrevendo(null);
      if (!id) return;
      const descricao = texto.trim() || undefined;
      const proximo = {
        ...atual.current,
        avulsos: atual.current.avulsos.map((a) => (a.id === id ? { ...a, descricao } : a)),
      };
      atual.current = proximo;
      setLocal(proximo);
    },
    [descrevendo],
  );

  const fecharDescricao = useCallback(() => setDescrevendo(null), []);

  const valor = useMemo<ValorDados>(() => {
    const derivados = derivar(base, local);
    const dados = baseFixa ? derivados : { ...derivados, agoraMinutos: relogio.minutos };
    const avulso = descrevendo ? local.avulsos.find((a) => a.id === descrevendo) : undefined;
    return {
      dados,
      habito: (id) => dados.habitos.find((h) => h.id === id),
      definirStatus,
      registrarAvulso,
      avulsoParaDescrever: avulso
        ? {
            id: avulso.id,
            habitoNome: base.habitos.find((h) => h.id === avulso.habitoId)?.nome ?? "",
            pontos: avulso.pontos,
            descricao: avulso.descricao,
          }
        : null,
      descreverAvulso,
      fecharDescricao,
    };
  }, [
    base,
    baseFixa,
    local,
    relogio.minutos,
    descrevendo,
    definirStatus,
    registrarAvulso,
    descreverAvulso,
    fecharDescricao,
  ]);

  return <ContextoDados.Provider value={valor}>{children}</ContextoDados.Provider>;
}

export function useDados(): ValorDados {
  const v = useContext(ContextoDados);
  if (!v) throw new Error("useDados fora do DadosProvider");
  return v;
}

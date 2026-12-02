import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { chaves, invalidacoes, invalidar } from "@/api/consultas";
import { type ApiDeDados, hojeImediato, useApiDeDados } from "@/api/dados";
import { ehErroDaApi, pedeRecarga, textoDoErro } from "@/api/erros";
import type { Dados, Habito, StatusDoItem } from "@/dados/tipos";
import { haptico } from "@/lib/haptico";
import { fusoDoUsuario, useRelogio } from "@/lib/relogio";
import { PONTOS_DO_NIVEL } from "@/logica/dificuldade";
import type { NivelDificuldade } from "@/tema/tokens";
import { TelaCarregando, TelaErro } from "@/ui/Estados";
import { useFeedback } from "@/ui/Feedback";
import { mostrarNoWidget } from "@/widget/atualizar";

import { ContextoConexao, type EstadoDaConexao } from "./Conexao";
import { derivar, ESTADO_LOCAL_VAZIO, type EstadoLocal, podar, type RegistroAvulsoLocal } from "./otimista";

/**
 * Estado das telas: a base do dia vem do TanStack Query (`chaves.hoje.dia`, carregada por
 * `apiDeDados.carregarHoje`) e os toques ficam por cima, otimistas (`otimista.ts`). Cada
 * toque vira uma chamada à API, numa fila por ocorrência (ou por avulso), para que
 * "concluir → desfazer" rápido chegue ao servidor na ordem. Na resposta, o toque é marcado
 * como confirmado e o dia é recarregado; quando a base nova chega, o otimista sai e vale o
 * servidor. Erro: o toque volta atrás, com toast e háptico de erro (§3.0).
 *
 * Primeira carga sem cache: skeleton; erro sem cache: "Tentar de novo"; erro com cache:
 * toast "Não foi possível atualizar" ou, sem conexão, a barra offline (ui/Estados.tsx).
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
  /** Por ocorrência (`Item.chave`). Devolve `true` se o status mudou (2º toque igual não repete nada). */
  definirStatus: (chave: string, status: StatusDoItem) => boolean;
  registrarAvulso: (habitoId: string, nivel: NivelDificuldade, descricao?: string) => void;
  avulsoParaDescrever: AvulsoParaDescrever | null;
  descreverAvulso: (texto: string) => void;
  fecharDescricao: () => void;
}

const ContextoDados = createContext<ValorDados | null>(null);

/**
 * Com `base` fixa (testes), sem relógio nem consulta: os dados valem como vieram, e os
 * toques só vão a uma API se `api` vier junto. Sem `base`, o dia vem da consulta.
 */
export function DadosProvider({ children, base, api }: { children: ReactNode; base?: Dados; api?: ApiDeDados }) {
  if (base) {
    return (
      <DadosComBase base={base} api={api}>
        {children}
      </DadosComBase>
    );
  }
  return <DadosDoDia>{children}</DadosDoDia>;
}

function DadosDoDia({ children }: { children: ReactNode }) {
  const api = useApiDeDados();
  const qc = useQueryClient();
  const feedback = useFeedback();
  const relogio = useRelogio();
  const [semConexao, setSemConexao] = useState(false);
  const consulta = useQuery({
    queryKey: chaves.hoje.dia(relogio.data),
    queryFn: () => api.carregarHoje(relogio.data),
    initialData: hojeImediato ? () => hojeImediato?.(relogio.data) : undefined,
    // Na virada do dia, o dia anterior fica na tela até o novo chegar (sem skeleton).
    placeholderData: (anterior) => anterior,
    // Offline: tenta de novo sozinho de tempos em tempos.
    refetchInterval: semConexao ? 15_000 : false,
  });
  const { error, errorUpdatedAt, dataUpdatedAt, refetch } = consulta;
  const temDados = consulta.data !== undefined;
  const avisado = useRef(0);

  // Sem conexão = a última busca falhou por rede depois da última que deu certo.
  useEffect(() => {
    const falhou = error !== null && errorUpdatedAt > dataUpdatedAt;
    setSemConexao(falhou && ehErroDaApi(error) && error.semConexao);
    // Erro com cache que não é de conexão: mantém o cache e avisa (§3.0).
    const deConexaoOuSessao = ehErroDaApi(error) && (error.semConexao || error.tipo === "sessao");
    if (falhou && temDados && !deConexaoOuSessao && avisado.current !== errorUpdatedAt) {
      avisado.current = errorUpdatedAt;
      feedback.toast("Não foi possível atualizar");
    }
  }, [error, errorUpdatedAt, dataUpdatedAt, temDados, feedback]);

  const tentarDeNovo = useCallback(() => void refetch(), [refetch]);
  const conexao = useMemo<EstadoDaConexao>(
    () => ({ offline: semConexao, atualizadoEm: dataUpdatedAt || null, tentarDeNovo }),
    [semConexao, dataUpdatedAt, tentarDeNovo],
  );
  const aoConfirmar = useCallback(() => invalidar(qc, invalidacoes.registro), [qc]);

  if (!consulta.data) {
    if (consulta.isError) {
      return (
        <TelaErro
          aoTentar={tentarDeNovo}
          texto={ehErroDaApi(error) && error.semConexao ? "Sem conexão. Confira a internet e tente de novo." : undefined}
        />
      );
    }
    return <TelaCarregando />;
  }
  return (
    <ContextoConexao.Provider value={conexao}>
      <DadosComBase base={consulta.data} agoraMinutos={relogio.minutos} api={api} aoConfirmar={aoConfirmar} widget>
        {children}
      </DadosComBase>
    </ContextoConexao.Provider>
  );
}

/** Uma fila de promessas por chave: o próximo pedido só sai quando o anterior terminar. */
function useFilas() {
  const filas = useRef(new Map<string, Promise<void>>());
  return useCallback((chave: string, tarefa: () => Promise<void>) => {
    const anterior = filas.current.get(chave) ?? Promise.resolve();
    const proxima = anterior.then(tarefa, tarefa).catch(() => undefined);
    filas.current.set(chave, proxima);
    void proxima.then(() => {
      if (filas.current.get(chave) === proxima) filas.current.delete(chave);
    });
  }, []);
}

function DadosComBase({
  children,
  base,
  agoraMinutos,
  api,
  aoConfirmar,
  widget = false,
}: {
  children: ReactNode;
  base: Dados;
  /** Ausente: vale o `agoraMinutos` da base. */
  agoraMinutos?: number;
  /** Para onde os toques vão. Ausente (testes com base fixa): ficam só no aparelho. */
  api?: ApiDeDados;
  /** Depois de cada toque confirmado: recarregar o dia (e o resto que depende dele). */
  aoConfirmar?: () => Promise<void>;
  /** Dados reais do dia: o widget de ofensiva acompanha (otimista e depois o servidor). */
  widget?: boolean;
}) {
  const feedback = useFeedback();
  const [local, setLocal] = useState<EstadoLocal>(ESTADO_LOCAL_VAZIO);
  const atual = useRef(local);
  const baseAtual = useRef(base);
  baseAtual.current = base;
  /** Celebração da meta: uma vez por hábito por dia (desfazer e refazer não repete). Chave "dia:hábito". */
  const celebrados = useRef(new Set<string>());
  const [descrevendo, setDescrevendo] = useState<string | null>(null);
  const enfileirar = useFilas();
  /** Versão do último toque de cada ocorrência: a resposta de um toque já superado é ignorada. */
  const versoes = useRef(new Map<string, number>());
  /** Avulsos enviados (id local → hábito, pontos e id do servidor), mesmo depois de sair do otimista. */
  const enviados = useRef(
    new Map<string, { habitoId: string; nivel: NivelDificuldade; pontos: number; descricao?: string; servidorId?: string }>(),
  );

  const guardar = useCallback((proximo: EstadoLocal) => {
    atual.current = proximo;
    setLocal(proximo);
  }, []);

  // Base nova: os toques que ela já contém saem do estado local.
  useEffect(() => {
    const p = podar(base, atual.current);
    if (p !== atual.current) guardar(p);
  }, [base, guardar]);

  const aplicar = useCallback(
    (proximo: EstadoLocal) => {
      const antes = derivar(baseAtual.current, atual.current);
      const depois = derivar(baseAtual.current, proximo);
      guardar(proximo);
      return { antes, depois };
    },
    [guardar],
  );

  const celebrarMeta = useCallback(
    (h: Habito, dia: string) => {
      const chave = `${dia}:${h.id}`;
      if (celebrados.current.has(chave)) return;
      celebrados.current.add(chave);
      haptico.sucesso();
      feedback.celebrar({
        titulo: `Meta batida em ${h.nome}!`,
        texto: `Semana: ${h.semana.diasComMeta} de ${h.semana.diasAtivos}`,
        mascote: h.mascote,
      });
    },
    [feedback],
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
        if (!a.bateuMeta && h.bateuMeta) celebrarMeta(h, depois.hoje);
      }
    },
    [celebrarMeta, feedback],
  );

  /** A resposta do servidor: se ele diz que a meta foi batida e o otimista não viu, celebra agora. */
  const conferirMetas = useCallback(
    (habitos: Habito[]) => {
      for (const h of habitos) if (h.bateuMeta) celebrarMeta(h, baseAtual.current.hoje);
    },
    [celebrarMeta],
  );

  const falhou = useCallback(
    (erro: unknown) => {
      haptico.erro();
      feedback.toast(textoDoErro(erro));
      if (pedeRecarga(erro)) void aoConfirmar?.();
    },
    [aoConfirmar, feedback],
  );

  /** Guarda o status local e o manda ao servidor, na fila da ocorrência. */
  const mudarStatus = useCallback(
    (chave: string, status: StatusDoItem) => {
      const item = baseAtual.current.itens.find((i) => i.chave === chave);
      if (!item) return null;
      const versao = (versoes.current.get(chave) ?? 0) + 1;
      versoes.current.set(chave, versao);
      const confirmados = { ...atual.current.confirmados };
      delete confirmados[chave];
      const r = aplicar({ ...atual.current, status: { ...atual.current.status, [chave]: status }, confirmados });
      if (api) {
        enfileirar(chave, async () => {
          try {
            const resposta = await api.registrar(item.id, item.dataOriginal, status);
            if (versoes.current.get(chave) !== versao) return;
            guardar({ ...atual.current, confirmados: { ...atual.current.confirmados, [chave]: Date.now() } });
            conferirMetas(resposta.habitos);
            await aoConfirmar?.();
          } catch (erro) {
            if (versoes.current.get(chave) !== versao) return;
            const s = { ...atual.current.status };
            delete s[chave];
            guardar({ ...atual.current, status: s });
            falhou(erro);
          }
        });
      }
      return r;
    },
    [aoConfirmar, api, aplicar, conferirMetas, enfileirar, falhou, guardar],
  );

  const definirStatus = useCallback(
    (chave: string, status: StatusDoItem) => {
      const item = derivar(baseAtual.current, atual.current).itens.find((i) => i.chave === chave);
      if (!item) return false;
      const anterior = item.status;
      // Toque repetido (ex.: duplo, com closure velha): sem efeito e sem um "Desfazer" que voltaria ao mesmo status.
      if (anterior === status) return false;
      const r = mudarStatus(chave, status);
      if (!r) return false;
      haptico.leve();
      comemorar(r.antes, r.depois);
      if (status === "concluida" || status === "fui" || status === "naoFui") {
        const texto = status === "concluida" ? "Concluído" : status === "fui" ? "Fui" : "Não fui";
        feedback.snackbar(texto, { texto: "Desfazer", aoTocar: () => void mudarStatus(chave, anterior) });
      }
      return true;
    },
    [comemorar, feedback, mudarStatus],
  );

  /** Desfazer um avulso: some do otimista; se já estava na base, entra um negativo até a base nova. */
  const desfazerAvulso = useCallback(
    (id: string) => {
      const enviado = enviados.current.get(id);
      if (!enviado) return;
      const presente = atual.current.avulsos.some((a) => a.id === id);
      const negativo: RegistroAvulsoLocal | null = presente
        ? null
        : { id: `${id}-desfeito`, data: baseAtual.current.hoje, habitoId: enviado.habitoId, nivel: enviado.nivel, pontos: -enviado.pontos };
      aplicar({
        ...atual.current,
        avulsos: negativo ? [...atual.current.avulsos, negativo] : atual.current.avulsos.filter((a) => a.id !== id),
      });
      if (!api) return;
      enfileirar(id, async () => {
        const servidorId = enviados.current.get(id)?.servidorId;
        if (!servidorId) return; // o envio falhou: não há o que desfazer no servidor
        try {
          await api.desfazerAvulso(enviado.habitoId, servidorId);
          enviados.current.delete(id);
          if (negativo) {
            const agora = Date.now();
            guardar({
              ...atual.current,
              avulsos: atual.current.avulsos.map((a) => (a.id === negativo.id ? { ...a, confirmadoEm: agora } : a)),
            });
          }
          await aoConfirmar?.();
        } catch (erro) {
          if (negativo) guardar({ ...atual.current, avulsos: atual.current.avulsos.filter((a) => a.id !== negativo.id) });
          falhou(erro);
        }
      });
    },
    [aoConfirmar, api, aplicar, enfileirar, falhou, guardar],
  );

  const registrarAvulso = useCallback(
    (habitoId: string, nivel: NivelDificuldade, descricao?: string) => {
      const h = baseAtual.current.habitos.find((x) => x.id === habitoId);
      if (!h) return;
      const id = `avulso-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const pontos = PONTOS_DO_NIVEL[nivel];
      const registro: RegistroAvulsoLocal = {
        id,
        data: baseAtual.current.hoje,
        habitoId,
        nivel,
        pontos,
        descricao: descricao?.trim() || undefined,
      };
      enviados.current.set(id, { habitoId, nivel, pontos, descricao: registro.descricao });
      const { antes, depois } = aplicar({ ...atual.current, avulsos: [...atual.current.avulsos, registro] });
      haptico.leve();
      comemorar(antes, depois);
      if (api) {
        enfileirar(id, async () => {
          try {
            const r = await api.registrarAvulso(habitoId, nivel, registro.descricao);
            const e = enviados.current.get(id);
            if (e) e.servidorId = r.id;
            const agora = Date.now();
            guardar({
              ...atual.current,
              avulsos: atual.current.avulsos.map((a) => (a.id === id ? { ...a, servidorId: r.id, confirmadoEm: agora } : a)),
            });
            conferirMetas([r.habito]);
            await aoConfirmar?.();
          } catch (erro) {
            enviados.current.delete(id);
            guardar({ ...atual.current, avulsos: atual.current.avulsos.filter((a) => a.id !== id) });
            falhou(erro);
          }
        });
      }
      // §3.5: "+2 em Saúde · Adicionar descrição · Desfazer"
      feedback.snackbar(
        `+${pontos} em ${h.nome}`,
        { texto: "Desfazer", aoTocar: () => desfazerAvulso(id) },
        // Veio do formulário já com descrição: não oferece de novo.
        registro.descricao ? undefined : { texto: "Adicionar descrição", aoTocar: () => setDescrevendo(id) },
      );
    },
    [aoConfirmar, api, aplicar, comemorar, conferirMetas, desfazerAvulso, enfileirar, falhou, feedback, guardar],
  );

  const descreverAvulso = useCallback(
    (texto: string) => {
      const id = descrevendo;
      setDescrevendo(null);
      if (!id) return;
      const descricao = texto.trim() || undefined;
      guardar({
        ...atual.current,
        avulsos: atual.current.avulsos.map((a) => (a.id === id ? { ...a, descricao } : a)),
      });
      const enviado = enviados.current.get(id);
      if (enviado) enviado.descricao = descricao;
      if (!api || !enviado) return;
      enfileirar(id, async () => {
        const servidorId = enviados.current.get(id)?.servidorId;
        if (!servidorId) return;
        try {
          await api.descreverAvulso(enviado.habitoId, servidorId, descricao ?? null);
        } catch (erro) {
          falhou(erro);
        }
      });
    },
    [api, descrevendo, enfileirar, falhou, guardar],
  );

  const fecharDescricao = useCallback(() => setDescrevendo(null), []);

  const valor = useMemo<ValorDados>(() => {
    const derivados = derivar(base, local);
    const dados = agoraMinutos === undefined ? derivados : { ...derivados, agoraMinutos };
    const enviado = descrevendo ? enviados.current.get(descrevendo) : undefined;
    return {
      dados,
      habito: (id) => dados.habitos.find((h) => h.id === id),
      definirStatus,
      registrarAvulso,
      avulsoParaDescrever:
        descrevendo && enviado
          ? {
              id: descrevendo,
              habitoNome: base.habitos.find((h) => h.id === enviado.habitoId)?.nome ?? "",
              pontos: enviado.pontos,
              descricao: enviado.descricao,
            }
          : null,
      descreverAvulso,
      fecharDescricao,
    };
  }, [base, agoraMinutos, local, descrevendo, definirStatus, registrarAvulso, descreverAvulso, fecharDescricao]);

  // Widget de ofensiva (§2.10): a cada mudança da ofensiva geral (toque otimista, resposta da
  // API, dia novo ou volta da conexão), o widget redesenha com o que o app mostra.
  const { hoje } = valor.dados;
  const { dias, mantidaHoje } = valor.dados.geral.ofensiva;
  const folgaHoje = valor.dados.geral.resumo.todosDeFolga;
  const lidoEm = base.carregadoEm;
  useEffect(() => {
    if (!widget) return;
    mostrarNoWidget({ data: hoje, fuso: fusoDoUsuario(), dias, mantidaHoje, folgaHoje, lidoEm: lidoEm ?? Date.now() });
  }, [widget, hoje, dias, mantidaHoje, folgaHoje, lidoEm]);

  return <ContextoDados.Provider value={valor}>{children}</ContextoDados.Provider>;
}

export function useDados(): ValorDados {
  const v = useContext(ContextoDados);
  if (!v) throw new Error("useDados fora do DadosProvider");
  return v;
}

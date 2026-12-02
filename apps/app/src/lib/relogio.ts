import { useEffect, useState } from "react";
import { AppState } from "react-native";

import type { DataCivil } from "@/dados/tipos";

/**
 * Relógio do app: o dia e a hora "de agora" no fuso do usuário (arquitetura: dia e hora
 * sempre no fuso do usuário). O fuso é lido num ponto só, `fusoDoUsuario`.
 */

/** Fuso vindo da conta (API). Enquanto não houver, vale o do aparelho. */
let fusoDaConta: string | null = null;

/** Único ponto de troca do fuso: quando a API devolver o da conta, chame isto. */
export function definirFusoDaConta(fuso: string | null): void {
  fusoDaConta = fuso;
}

export function fusoDoUsuario(): string {
  return fusoDaConta ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export interface Instante {
  data: DataCivil;
  /** Minutos desde 00:00 no fuso. */
  minutos: number;
}

/** Data civil e minutos do dia de `agora` no fuso indicado. */
export function instanteNoFuso(agora: Date, fuso: string): Instante {
  try {
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(agora);
    const v = (t: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === t)?.value ?? "";
    const h = Number(v("hour")) % 24;
    return { data: `${v("year")}-${v("month")}-${v("day")}`, minutos: h * 60 + Number(v("minute")) };
  } catch {
    // Fuso inválido ou Intl sem fusos: cai no relógio local do aparelho.
    const p = (n: number) => String(n).padStart(2, "0");
    return {
      data: `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`,
      minutos: agora.getHours() * 60 + agora.getMinutes(),
    };
  }
}

const agoraNoFuso = () => instanteNoFuso(new Date(), fusoDoUsuario());

/**
 * O instante atual, atualizado a cada virada de minuto e quando o app volta ao primeiro
 * plano (o timer não roda em segundo plano). `ativo = false` desliga o relógio.
 */
export function useRelogio(ativo = true): Instante {
  const [instante, setInstante] = useState(agoraNoFuso);

  useEffect(() => {
    if (!ativo) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const atualizar = () => {
      const novo = agoraNoFuso();
      setInstante((v) => (v.data === novo.data && v.minutos === novo.minutos ? v : novo));
    };
    const agendar = () => {
      clearTimeout(timer);
      // acorda logo depois da próxima virada de minuto
      timer = setTimeout(() => {
        atualizar();
        agendar();
      }, 60_000 - (Date.now() % 60_000) + 50);
    };
    atualizar();
    agendar();
    const sub = AppState.addEventListener("change", (estado) => {
      if (estado === "active") {
        atualizar();
        agendar();
      }
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [ativo]);

  return instante;
}

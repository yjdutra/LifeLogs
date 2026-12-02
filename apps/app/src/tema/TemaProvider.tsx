import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";

import { type Cores, coresClaro, coresEscuro, type Esquema, sombras } from "./tokens";

/** Aparência escolhida em Ajustes (§3.12). Sistema é o padrão. */
export type PreferenciaAparencia = "sistema" | "claro" | "escuro";

const CHAVE = "lifelogs.aparencia";

interface ValorTema {
  esquema: Esquema;
  cores: Cores;
  sombras: ReturnType<typeof sombras>;
  preferencia: PreferenciaAparencia;
  definirPreferencia: (p: PreferenciaAparencia) => void;
}

const ContextoTema = createContext<ValorTema | null>(null);

export function resolverEsquema(
  preferencia: PreferenciaAparencia,
  doSistema: string | null | undefined,
): Esquema {
  if (preferencia !== "sistema") return preferencia;
  return doSistema === "light" ? "claro" : "escuro";
}

function ehPreferencia(v: unknown): v is PreferenciaAparencia {
  return v === "sistema" || v === "claro" || v === "escuro";
}

export function TemaProvider({ children }: { children: ReactNode }) {
  const doSistema = useColorScheme();
  const [preferencia, setPreferencia] = useState<PreferenciaAparencia>("sistema");

  useEffect(() => {
    AsyncStorage.getItem(CHAVE)
      .then((v) => {
        if (ehPreferencia(v)) setPreferencia(v);
      })
      .catch(() => undefined);
  }, []);

  const definirPreferencia = useCallback((p: PreferenciaAparencia) => {
    setPreferencia(p);
    AsyncStorage.setItem(CHAVE, p).catch(() => undefined);
  }, []);

  const valor = useMemo<ValorTema>(() => {
    const esquema = resolverEsquema(preferencia, doSistema);
    return {
      esquema,
      cores: esquema === "escuro" ? coresEscuro : coresClaro,
      sombras: sombras(esquema),
      preferencia,
      definirPreferencia,
    };
  }, [preferencia, doSistema, definirPreferencia]);

  return <ContextoTema.Provider value={valor}>{children}</ContextoTema.Provider>;
}

export function useTema(): ValorTema {
  const v = useContext(ContextoTema);
  if (!v) throw new Error("useTema fora do TemaProvider");
  return v;
}

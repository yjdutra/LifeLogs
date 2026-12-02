import { useLocalSearchParams } from "expo-router";

import { TelaOfensiva } from "@/telas/TelaOfensiva";

/** Hábito: TelaOfensiva no escopo do hábito. Deep link lifelogs://habito/{id}. */
export default function HabitoTela() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TelaOfensiva escopo="habito" habitoId={id} />;
}

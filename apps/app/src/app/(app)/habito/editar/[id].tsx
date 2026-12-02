import { useLocalSearchParams } from "expo-router";

import { FormHabito } from "@/telas/FormHabito";

/** Editar hábito (§3.11), em modal. */
export default function EditarHabito() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <FormHabito habitoId={id} />;
}

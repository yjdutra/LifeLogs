import { Redirect } from "expo-router";

/** O app abre em Hoje (§1.2). A rota é /hoje para casar com o deep link lifelogs://hoje. */
export default function Inicio() {
  return <Redirect href="/hoje" />;
}

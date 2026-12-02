import Constants from "expo-constants";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, type TextInputInstance, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SENHA_MINIMA } from "@/api/contrato";
import { campoDoProblema, ehErroDaApi } from "@/api/erros";
import { MascoteApp } from "@/componentes/Mascote";
import { useSessao } from "@/estado/SessaoProvider";
import { semErros, validarCadastro, validarEntrada, type ErrosDeCampos } from "@/formularios/conta";
import { fusoDoUsuario } from "@/lib/relogio";
import { useTema } from "@/tema/TemaProvider";
import { espaco } from "@/tema/tokens";
import { Botao } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { Texto } from "@/ui/Texto";

/** Rótulo do aparelho na lista de sessões da conta ("SM-A176B"). */
const nomeDoAparelho = () => (Constants.deviceName ?? Platform.OS).slice(0, 80) || undefined;

/**
 * Login (§3.1) e "Criar sua conta" (primeiro uso: a API ainda não tem usuário). Sem
 * Google na v1. Sucesso vai para Hoje (a raiz troca a pilha quando a sessão entra).
 */
export function TelaEntrar() {
  const { estado } = useSessao();
  const { cores } = useTema();
  if (estado.fase !== "fora") return null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.fundo }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: espaco[6], gap: espaco[4] }}
        >
          <View style={{ alignItems: "center", gap: espaco[2], marginBottom: espaco[4] }}>
            <MascoteApp tamanho={88} expressao="feliz" />
            <Texto variante="titulo" accessibilityRole="header">
              {estado.precisaCadastro ? "Criar sua conta" : "LifeLogs"}
            </Texto>
            {estado.precisaCadastro ? (
              <Texto cor="textoSecundario" alinhar="center">
                Primeiro acesso: esta será a única conta do LifeLogs.
              </Texto>
            ) : null}
          </View>
          {estado.precisaCadastro ? <FormCadastro /> : <FormLogin semConexaoInicial={estado.semConexao} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AvisoSemConexao({ aoTentar, tentando }: { aoTentar: () => void; tentando: boolean }) {
  return (
    <View style={{ alignItems: "center", gap: espaco[1] }}>
      <Texto cor="textoSecundario" alinhar="center" accessibilityLiveRegion="polite">
        Sem conexão. Conecte-se para entrar.
      </Texto>
      <Botao texto="Tentar de novo" variante="texto" aoTocar={aoTentar} carregando={tentando} />
    </View>
  );
}

function FormLogin({ semConexaoInicial }: { semConexaoInicial: boolean }) {
  const { entrar, verificar } = useSessao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erros, setErros] = useState<ErrosDeCampos<"email" | "senha">>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [semConexao, setSemConexao] = useState(semConexaoInicial);
  const [tentando, setTentando] = useState(false);
  const campoSenha = useRef<TextInputInstance>(null);

  const enviar = async () => {
    const v = validarEntrada({ email, senha });
    setErros(v);
    setErroGeral(null);
    if (!semErros(v)) return;
    setEnviando(true);
    try {
      await entrar(email, senha, nomeDoAparelho());
    } catch (e) {
      setEnviando(false);
      if (ehErroDaApi(e) && e.semConexao) setSemConexao(true);
      else if (ehErroDaApi(e) && (e.status === 401 || e.status === 400)) setErroGeral("E-mail ou senha incorretos");
      else if (ehErroDaApi(e) && e.status === 429) setErroGeral("Muitas tentativas. Espere um pouco e tente de novo.");
      else setErroGeral("Não foi possível entrar. Tente de novo.");
    }
  };

  const tentarDeNovo = async () => {
    setTentando(true);
    const respondeu = await verificar();
    setTentando(false);
    setSemConexao(!respondeu);
  };

  return (
    <>
      <Campo
        rotulo="E-mail"
        value={email}
        onChangeText={setEmail}
        erro={erros.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => campoSenha.current?.focus()}
      />
      <Campo
        ref={campoSenha}
        rotulo="Senha"
        senha
        value={senha}
        onChangeText={setSenha}
        erro={erros.senha ?? erroGeral}
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={enviar}
      />
      <Botao
        texto="Entrar"
        aoTocar={enviar}
        carregando={enviando}
        desabilitado={semConexao}
        dica={semConexao ? "Conecte-se para entrar" : undefined}
      />
      {semConexao ? <AvisoSemConexao aoTentar={tentarDeNovo} tentando={tentando} /> : null}
    </>
  );
}

function FormCadastro() {
  const { cadastrar, verificar } = useSessao();
  const fuso = fusoDoUsuario();
  const [campos, setCampos] = useState({ nome: "", email: "", senha: "", confirmacao: "" });
  const [erros, setErros] = useState<ErrosDeCampos<keyof typeof campos>>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [semConexao, setSemConexao] = useState(false);
  const [tentando, setTentando] = useState(false);
  const refs = { email: useRef<TextInputInstance>(null), senha: useRef<TextInputInstance>(null), confirmacao: useRef<TextInputInstance>(null) };
  const mudar = (k: keyof typeof campos) => (v: string) => setCampos((c) => ({ ...c, [k]: v }));

  const enviar = async () => {
    const v = validarCadastro(campos);
    setErros(v);
    setErroGeral(null);
    if (!semErros(v)) return;
    setEnviando(true);
    try {
      await cadastrar({
        name: campos.nome.trim() || undefined,
        email: campos.email.trim(),
        password: campos.senha,
        timezone: fuso,
        deviceName: nomeDoAparelho(),
      });
    } catch (e) {
      setEnviando(false);
      if (ehErroDaApi(e) && e.semConexao) return setSemConexao(true);
      if (ehErroDaApi(e) && e.status === 403) {
        // Alguém criou a conta antes (conta única): passa para o Login.
        await verificar();
        return;
      }
      if (ehErroDaApi(e) && e.issues.length > 0) {
        const porCampo: ErrosDeCampos<keyof typeof campos> = {};
        const CAMPOS: Record<string, keyof typeof campos> = { password: "senha", email: "email", name: "nome" };
        for (const i of e.issues) {
          const campo = CAMPOS[campoDoProblema(i)];
          if (campo) porCampo[campo] = i.message;
        }
        if (semErros(porCampo)) setErroGeral(e.message);
        return setErros(porCampo);
      }
      setErroGeral("Não foi possível criar a conta. Tente de novo.");
    }
  };

  return (
    <>
      <Campo
        rotulo="Nome (opcional)"
        value={campos.nome}
        onChangeText={mudar("nome")}
        erro={erros.nome}
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => refs.email.current?.focus()}
      />
      <Campo
        ref={refs.email}
        rotulo="E-mail"
        value={campos.email}
        onChangeText={mudar("email")}
        erro={erros.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => refs.senha.current?.focus()}
      />
      <Campo
        ref={refs.senha}
        rotulo="Senha"
        senha
        value={campos.senha}
        onChangeText={mudar("senha")}
        erro={erros.senha}
        dica={`Mínimo de ${SENHA_MINIMA} caracteres`}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => refs.confirmacao.current?.focus()}
      />
      <Campo
        ref={refs.confirmacao}
        rotulo="Confirmar senha"
        senha
        value={campos.confirmacao}
        onChangeText={mudar("confirmacao")}
        erro={erros.confirmacao ?? erroGeral}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={enviar}
      />
      <Texto variante="legenda" cor="textoSecundario">
        Fuso horário: {fuso} (detectado no aparelho)
      </Texto>
      <Botao
        texto="Criar conta"
        aoTocar={enviar}
        carregando={enviando}
        desabilitado={semConexao}
        dica={semConexao ? "Conecte-se para criar a conta" : undefined}
      />
      {semConexao ? (
        <AvisoSemConexao
          tentando={tentando}
          aoTentar={async () => {
            setTentando(true);
            const respondeu = await verificar();
            setTentando(false);
            setSemConexao(!respondeu);
          }}
        />
      ) : null}
    </>
  );
}

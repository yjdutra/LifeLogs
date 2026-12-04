#!/usr/bin/env bash
# APK de release do LifeLogs, compilado nesta máquina (sem conta Expo).
#
#   EXPO_PUBLIC_API_URL=https://<sua-api> LIFELOGS_SEGREDOS=<pasta> apps/app/scripts/build-apk.sh
#
# As duas variáveis são obrigatórias: nem a URL de produção nem o caminho dos segredos
# ficam no repositório.
#
# Segredos: nenhum aqui. Ficam fora do repositório, na pasta LIFELOGS_SEGREDOS:
#   lifelogs-release.keystore e lifelogs-release.senha (assinatura);
#   google-services.json (Firebase do app com.yjdutra.lifelogs, para o push FCM). O app.json
#   aponta para apps/app/google-services.json (no .gitignore); o script o copia para lá só
#   durante o prebuild e apaga no fim.
# O APK sai em android/app/build/outputs/apk/release/app-release.apk.
set -euo pipefail

APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SEGREDOS="${LIFELOGS_SEGREDOS:?defina LIFELOGS_SEGREDOS (pasta com o keystore e a senha)}"
KEYSTORE="$SEGREDOS/lifelogs-release.keystore"
SENHA_ARQ="$SEGREDOS/lifelogs-release.senha"
GOOGLE_SERVICES="$SEGREDOS/google-services.json"
PACOTE_ANDROID="com.yjdutra.lifelogs"
ALIAS="lifelogs"

export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:?defina EXPO_PUBLIC_API_URL (endereço da API embutido no APK)}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export NODE_ENV=production
# Só arm64 (o celular do usuário e quase todo Android atual): APK ~4x menor e build mais
# rápido. Para todos: LIFELOGS_ABIS=armeabi-v7a,arm64-v8a,x86,x86_64
export ORG_GRADLE_PROJECT_reactNativeArchitectures="${LIFELOGS_ABIS:-arm64-v8a}"

for f in "$KEYSTORE" "$SENHA_ARQ"; do
  [ -f "$f" ] || { echo "Falta $f (defina LIFELOGS_SEGREDOS)." >&2; exit 1; }
done
if [ ! -f "$GOOGLE_SERVICES" ]; then
  echo "Falta $GOOGLE_SERVICES." >&2
  echo "Sem ele o APK não recebe push. No console do Firebase, adicione o app Android" >&2
  echo "$PACOTE_ANDROID, baixe o google-services.json e ponha nessa pasta." >&2
  exit 1
fi
grep -q "\"package_name\": *\"$PACOTE_ANDROID\"" "$GOOGLE_SERVICES" || {
  echo "$GOOGLE_SERVICES não tem o app $PACOTE_ANDROID (baixe o do app certo no Firebase)." >&2
  exit 1
}

cd "$APP"
echo "› API embutida no APK: $EXPO_PUBLIC_API_URL"

# android/ é gerada (CNG) e fica fora do git. Prebuild de novo aplica app.json e plugins.
# O prebuild troca os scripts "android"/"ios" do package.json; o fluxo de dev usa Expo Go,
# então o package.json volta como estava.
PACOTE="$(mktemp)"
cp package.json "$PACOTE"
# O google-services.json só existe em apps/app durante o prebuild (que o copia para android/app).
trap 'cp "$PACOTE" "$APP/package.json"; rm -f "$PACOTE" "$APP/google-services.json"' EXIT
cp "$GOOGLE_SERVICES" "$APP/google-services.json"
npx expo prebuild --platform android --no-install
cp "$PACOTE" package.json

# Senha só no ambiente deste processo (o Gradle lê ORG_GRADLE_PROJECT_* como -P).
SENHA="$(cat "$SENHA_ARQ")"
export ORG_GRADLE_PROJECT_LIFELOGS_UPLOAD_STORE_FILE="$KEYSTORE"
export ORG_GRADLE_PROJECT_LIFELOGS_UPLOAD_KEY_ALIAS="$ALIAS"
export ORG_GRADLE_PROJECT_LIFELOGS_UPLOAD_STORE_PASSWORD="$SENHA"
export ORG_GRADLE_PROJECT_LIFELOGS_UPLOAD_KEY_PASSWORD="$SENHA"
unset SENHA

(cd android && ./gradlew assembleRelease --console=plain)

APK="$APP/android/app/build/outputs/apk/release/app-release.apk"
APKSIGNER="$(ls -d "$ANDROID_HOME"/build-tools/*/ | grep -v rc | sort -V | tail -1)apksigner"
"$APKSIGNER" verify --verbose "$APK" | head -5

# Confere que assinou com o keystore de release (e não caiu na chave de debug).
ESPERADO="$(keytool -list -keystore "$KEYSTORE" -alias "$ALIAS" -storepass:file "$SENHA_ARQ" 2>/dev/null \
  | grep -o 'SHA-256[^:]*: .*' | sed 's/.*: //; s/://g' | tr 'A-Z' 'a-z')"
OBTIDO="$("$APKSIGNER" verify --print-certs "$APK" | grep -m1 'SHA-256 digest' | sed 's/.*: //')"
if [ -z "$ESPERADO" ] || [ "$ESPERADO" != "$OBTIDO" ]; then
  echo "APK NÃO está assinado com o keystore de release." >&2
  exit 1
fi
echo "› Assinado com o keystore de release (SHA-256 ${OBTIDO:0:16}…)"
echo "› APK: $APK ($(du -h "$APK" | cut -f1))"

#!/usr/bin/env bash
# APK de release do LifeLogs, compilado nesta máquina (sem conta Expo).
#
#   EXPO_PUBLIC_API_URL=https://<sua-api> LIFELOGS_SEGREDOS=<pasta> apps/app/scripts/build-apk.sh
#
# As duas variáveis são obrigatórias: nem a URL de produção nem o caminho dos segredos
# ficam no repositório.
#
# Segredos: nenhum aqui. O keystore e a senha ficam fora do repositório, na pasta
# LIFELOGS_SEGREDOS (arquivos lifelogs-release.keystore e lifelogs-release.senha).
# O APK sai em android/app/build/outputs/apk/release/app-release.apk.
set -euo pipefail

APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SEGREDOS="${LIFELOGS_SEGREDOS:?defina LIFELOGS_SEGREDOS (pasta com o keystore e a senha)}"
KEYSTORE="$SEGREDOS/lifelogs-release.keystore"
SENHA_ARQ="$SEGREDOS/lifelogs-release.senha"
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

cd "$APP"
echo "› API embutida no APK: $EXPO_PUBLIC_API_URL"

# android/ é gerada (CNG) e fica fora do git. Prebuild de novo aplica app.json e plugins.
# O prebuild troca os scripts "android"/"ios" do package.json; o fluxo de dev usa Expo Go,
# então o package.json volta como estava.
PACOTE="$(mktemp)"
cp package.json "$PACOTE"
trap 'cp "$PACOTE" "$APP/package.json"; rm -f "$PACOTE"' EXIT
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

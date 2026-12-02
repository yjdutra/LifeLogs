/**
 * Assinatura do APK de release com o keystore próprio do LifeLogs.
 *
 * A pasta android/ é gerada (`expo prebuild`) e fica fora do git, então a configuração entra
 * por este plugin. Nenhum segredo mora aqui: o caminho do keystore, o alias e as senhas vêm de
 * propriedades do Gradle (`-P`, ~/.gradle/gradle.properties ou variáveis
 * `ORG_GRADLE_PROJECT_*`), que o scripts/build-apk.sh preenche lendo a pasta de segredos.
 * Sem as propriedades, o release continua assinado com a chave de debug (útil para
 * `expo run:android --variant release`), e o script recusa esse APK.
 */
const { withAppBuildGradle } = require("expo/config-plugins");

const MARCA = "// lifelogs: assinatura de release";

const CONFIG_RELEASE = `
        ${MARCA}
        release {
            if (project.hasProperty("LIFELOGS_UPLOAD_STORE_FILE")) {
                storeFile file(project.property("LIFELOGS_UPLOAD_STORE_FILE"))
                storePassword project.property("LIFELOGS_UPLOAD_STORE_PASSWORD")
                keyAlias project.property("LIFELOGS_UPLOAD_KEY_ALIAS")
                keyPassword project.property("LIFELOGS_UPLOAD_KEY_PASSWORD")
            }
        }`;

const ASSINATURA_DO_RELEASE =
  'signingConfig project.hasProperty("LIFELOGS_UPLOAD_STORE_FILE") ? signingConfigs.release : signingConfigs.debug';

function aplicar(gradle) {
  if (gradle.includes(MARCA)) return gradle;
  const comConfig = gradle.replace(/signingConfigs\s*\{/, (m) => `${m}${CONFIG_RELEASE}`);
  if (comConfig === gradle) throw new Error("assinatura-release: bloco signingConfigs não encontrado");
  // Dentro de buildTypes { ... release { ... signingConfig signingConfigs.debug ... } }
  const comRelease = comConfig.replace(
    /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
    `$1${ASSINATURA_DO_RELEASE}`,
  );
  if (comRelease === comConfig) throw new Error("assinatura-release: buildTypes.release não encontrado");
  return comRelease;
}

module.exports = function assinaturaRelease(config) {
  return withAppBuildGradle(config, (c) => {
    if (c.modResults.language !== "groovy") {
      throw new Error("assinatura-release: só sei editar build.gradle em Groovy");
    }
    c.modResults.contents = aplicar(c.modResults.contents);
    return c;
  });
};

module.exports.aplicar = aplicar;

const { withAppBuildGradle, withProjectBuildGradle } = require("expo/config-plugins");

const MARKER = "// @servicehub short-cxx-path";

/**
 * Gradle appended to the root `build.gradle`.
 *
 * The guard is written in Gradle, not in JavaScript, on purpose: `prebuild`
 * may run on a different machine than the build (CI prebuilds on Linux), so
 * deciding at prebuild time would bake the wrong answer into a generated file
 * someone else compiles. Asked at build time, it is right either way.
 *
 * `C:/cx` is deliberately almost as short as a path can be. The whole point is
 * the character count, so there is no room to be descriptive here; the comment
 * carries the meaning instead.
 */
const GRADLE = `
${MARKER} — ver docs/build/windows-cxx-path.md
// Mueve el directorio de build nativo (.cxx) de cada libreria a una ruta
// corta, SOLO en Windows. Por defecto vive dentro de node_modules/<lib>/android,
// y para react-native-reanimated en release eso deja rutas de 255 caracteres
// que ninja no logra resolver: da "manifest 'build.ninja' still dirty after
// 100 tries" y el build de release no compila. En release y no en debug porque
// el segmento "RelWithDebInfo" tiene 9 caracteres mas que "Debug".
if (System.getProperty("os.name").toLowerCase().contains("windows")) {
  subprojects { subproject ->
    subproject.plugins.withId("com.android.library") {
      subproject.android {
        externalNativeBuild {
          cmake { buildStagingDirectory = new File("C:/cx/\${subproject.name}") }
        }
      }
    }
  }
}
`;

/**
 * Lo mismo para el modulo `app`, que necesita las dos piezas.
 *
 * No se puede hacer desde el `subprojects` de la raiz: para una aplicacion,
 * AGP ya ha leido `buildStagingDirectory` cuando ese hook corre, y falla con
 * "It is too late to set buildStagingDirectory".
 *
 * `CMAKE_OBJECT_PATH_MAX` hace falta ademas de la ruta corta, no en su lugar:
 * CMake incrusta la ruta absoluta del fuente en el nombre del objeto, y solo
 * la de `RNCSafeAreaViewShadowNode.cpp.o` ya mide 273 caracteres. Se comprobo
 * quitando cada pieza por separado: sin la ruta corta vuelve a fallar.
 */
const APP_GRADLE = `
    ${MARKER}
    if (System.getProperty("os.name").toLowerCase().contains("windows")) {
        externalNativeBuild {
            cmake { buildStagingDirectory = new File("C:/cx/app") }
        }
        defaultConfig {
            externalNativeBuild {
                cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=240" }
            }
        }
    }
`;

function withAppModule(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== "groovy") {
      throw new Error(
        "with-windows-short-cxx-path: se esperaba app/build.gradle en Groovy, " +
          `y es ${cfg.modResults.language}.`,
      );
    }
    if (cfg.modResults.contents.includes(MARKER)) return cfg;

    const anchor = "android {\n";
    if (!cfg.modResults.contents.includes(anchor)) {
      throw new Error(
        "with-windows-short-cxx-path: no se encontro el bloque `android {` en " +
          "app/build.gradle; el plugin no puede aplicarse a ciegas.",
      );
    }
    cfg.modResults.contents = cfg.modResults.contents.replace(
      anchor,
      anchor + APP_GRADLE,
    );
    return cfg;
  });
}

function withLibraryModules(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== "groovy") {
      throw new Error(
        "with-windows-short-cxx-path: se esperaba un build.gradle en Groovy, " +
          `y es ${cfg.modResults.language}.`,
      );
    }
    // Idempotente: `prebuild` sin `--clean` vuelve a aplicar los plugins sobre
    // el archivo ya generado, y sin esto el bloque se duplicaria en cada pasada.
    if (cfg.modResults.contents.includes(MARKER)) return cfg;

    cfg.modResults.contents += GRADLE;
    return cfg;
  });
}

module.exports = function withWindowsShortCxxPath(config) {
  return withAppModule(withLibraryModules(config));
};

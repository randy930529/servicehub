# El build de release en Windows

> Resumen: en Windows el build de **release** no compilaba y el de debug sí. La
> causa es el límite de 260 caracteres por ruta, y el arreglo vive en el config
> plugin `plugins/with-windows-short-cxx-path.js`.

## El síntoma

```
> Task :react-native-reanimated:buildCMakeRelWithDebInfo[x86_64] FAILED
C/C++: ninja: error: manifest 'build.ninja' still dirty after 100 tries
```

El mensaje no menciona rutas, y ahí está la trampa: parece un problema de
dependencias o de estado sucio. No lo es.

## Qué pasa de verdad

`build.ninja` declara como dependencias suyas los ficheros `.cmake` que prefab
extrae de `ReactAndroid`, `fbjni` y `react-native-worklets`. En este proyecto la
ruta de uno de ellos mide **255 caracteres**:

```
…/node_modules/react-native-reanimated/android/.cxx/RelWithDebInfo/<hash>/prefab/
  x86_64/prefab/lib/x86_64-linux-android/cmake/react-native-worklets/
  react-native-workletsConfigVersion.cmake
```

ninja no consigue consultarlos, los da por inexistentes y por tanto por sucios.
Regenera `build.ninja`, vuelve a encontrarlos sucios, y a los 100 intentos se
rinde con el mensaje de arriba.

**Por qué release y no debug:** el segmento `RelWithDebInfo` tiene 9 caracteres
más que `Debug`. La misma ruta mide 246 en debug y 255 en release. El límite
cae justo en medio.

En el módulo `app` el mismo límite aparece sin disfraz:

```
ninja: error: Stat(…/RNCSafeAreaViewShadowNode.cpp.o): Filename longer than 260 characters
```

## El arreglo

`plugins/with-windows-short-cxx-path.js`, registrado en `app.json`. Dos piezas,
porque hacen falta las dos:

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| `buildStagingDirectory = C:/cx/<módulo>` | librerías y `app` | Saca el `.cxx` de `node_modules`, donde la ruta ya parte larga |
| `-DCMAKE_OBJECT_PATH_MAX=240` | solo `app` | CMake incrusta la ruta absoluta del fuente en el nombre del objeto; sin esto, `RNCSafeAreaViewShadowNode.cpp.o` mide 273 caracteres él solo |

Se comprobó quitando cada pieza por separado: **ninguna de las dos basta sola**.

El plugin decide en **Gradle**, no en JavaScript, si está en Windows. `prebuild`
puede correr en una máquina distinta de la que compila —en CI prebuildea
Linux—, así que resolverlo en prebuild grabaría la respuesta equivocada en un
fichero generado que compila otro.

Las librerías se configuran desde el `subprojects` de la raíz; el `app` no
puede, porque cuando ese hook corre AGP ya ha leído `buildStagingDirectory` y
falla con *"It is too late to set buildStagingDirectory"*. Por eso el plugin
escribe también en `android/app/build.gradle`.

## Lo que NO era

Vale la pena dejarlo escrito, porque las tres parecían plausibles y costaron
tiempo:

- **No es la ABI.** Acotar a `x86_64` falla igual.
- **No es `CONFIGURE_DEPENDS`.** Reanimated usa `file(GLOB_RECURSE …
  CONFIGURE_DEPENDS)` y ninja señala `cmake.verify_globs` como siempre sucio,
  pero eso es por diseño de CMake. Quitarlo no cambia nada.
- **No son los relojes.** Los ficheros prefab tienen fecha anterior a
  `build.ninja`.

Y un aviso sobre cómo *no* medirlo: **un junction corto no sirve como prueba.**
Crear `C:\sh` apuntando al proyecto y compilar desde ahí no acorta nada, porque
Gradle resuelve el enlace a la ruta real — en el log sigue apareciendo la larga.
Esa prueba hizo descartar la longitud de ruta durante días, cuando era la causa.

## Si vuelve a aparecer

Que el proyecto se mueva más abajo en el disco gasta el presupuesto de
caracteres otra vez. El margen de hoy sale de que la raíz esté en
`C:/Users/randy/Documents/PROJECTS/react-native-learning/servicehub` (62
caracteres). Para medir el caso peor:

```bash
find node_modules/*/android/.cxx -type f 2>/dev/null \
  | awk -v p="$(pwd)/" '{print length(p $0), $0}' | sort -rn | head -3
```

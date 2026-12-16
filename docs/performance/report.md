# Performance: qué se midió, qué cambió y qué no

Las cifras de este documento salen de `pnpm bench`
(`__tests__/performance/*.bench.test.tsx`). Cada una se tomó **en las dos
direcciones**: con la optimización y sin ella, revirtiendo el cambio y
volviéndolo a aplicar — no de memoria.

---

## 1. Qué miden estos números, y qué no

El banco cuenta **renders de componentes** y **evaluaciones de módulo**, en
Node, bajo `jest-expo`.

- Los **conteos de render se trasladan al dispositivo tal cual**: el
  reconciliador de React hace el mismo trabajo allí. Si una tecla provoca 10
  renders aquí, provoca 10 allí.
- Los **milisegundos no**. Aquí no hay puente nativo, ni layout de Yoga, ni
  GPU. Cualquier cifra en milisegundos de dispositivo tiene que salir de un
  dispositivo, y en este repo todavía no hay ninguna.

Por eso el documento habla de renders evitados y de bytes, no de FPS.

---

## 2. El hotspot: listas que se redibujaban enteras al teclear

| Escenario | Antes | Después |
| --- | --- | --- |
| Catálogo, 30 servicios — **una tecla** en el buscador | **10** re-renders de tarjeta | **0** |
| Catálogo — cambiar a vista mapa | 0 | 0 |
| Chat, 40 mensajes — **una tecla** en el compositor | **10** re-renders de burbuja | **0** |
| Chat — **cuatro** teclas | **40** | **0** |

### La causa

**Cero `memo()` en toda la app**, combinado con `renderItem` y `keyExtractor`
declarados inline en las cinco listas.

Cada pulsación re-renderiza la pantalla (el texto del buscador es estado
local). Eso crea un `renderItem` nuevo, `FlatList` invalida todas las celdas
montadas, y cada fila se vuelve a dibujar con datos idénticos — mientras la
query que de verdad depende del texto sigue *debounced* y ni siquiera ha
salido.

### El arreglo

En las seis listas (catálogo, mis servicios, conversaciones, chat, mis
reservas, historial de pagos):

1. La fila va en `memo()`.
2. `keyExtractor` a nivel de módulo (no cierra sobre nada).
3. `renderItem` en `useCallback`.

Y el detalle sin el cual nada de lo anterior sirve: **los `onPress` reciben el
item en vez de cerrar sobre él**. Con una firma `() => void` cada fila necesita
su propia flecha, que es una identidad nueva en cada render del padre, y
`memo` no puede sostener nada. Con `(service: Service) => void` la pantalla
tiene **un** handler estable para toda la lista.

`MessageBubble` se movió a `src/features/chat/components/message-bubble.tsx`
—donde el proyecto ya pone las filas— para poder medirlo desde fuera.

---

## 3. Un fallo del harness que hacía invisible todo esto

**El mock global de `expo-router` devolvía un objeto nuevo en cada llamada.**
El real, `useRouter()`, devuelve un singleton de módulo y conserva su
identidad entre renders.

El mock invalidaba todo `useCallback` que dependiera del router, y con él todo
`memo` río abajo. Hacía dos daños opuestos a la vez:

- los tests de pantalla reportaban re-renders que la app no hace;
- y una optimización **real** se medía como cero mejora.

Pasó literalmente en esta semana: apliqué el `memo`, medí, y seguía dando 10.
Arreglado en `jest.setup.ts`.

La lección que vale guardar: **un doble que miente sobre la identidad de los
objetos no es un detalle de test**, porque la identidad es precisamente el
mecanismo que se está midiendo.

---

## 4. Arranque: el mapa ya no se evalúa si nadie lo abre

| | Antes | Después |
| --- | --- | --- |
| `react-native-maps` evaluado mostrando la **lista** | **1×** | **0×** |
| …tras pulsar "mapa" | 1× | 1× |

`react-native-maps` es la dependencia más pesada de la app, y el catálogo es
una pestaña en la que la app aterriza. Importarlo arriba significaba que
**todo** arranque en frío pagaba por evaluarlo, incluida la mayoría que nunca
sale de la lista.

Esto no es teórico: la config de Metro de Expo pone `inlineRequires: false`
para producción (verificado llamando a `getTransformOptions` con
`dev: false`), así que un import de nivel superior sí se evalúa de forma
anticipada.

El mapa está detrás de un toggle explícito, así que hay un momento natural
para un spinner y las dos vistas nunca comparten pantalla: `lazy` + `Suspense`
encaja sin salto de layout.

> **Por qué `require` y no `import()` dentro del `lazy`.** Los dos difieren el
> cuerpo del módulo, que es lo que importa. Pero bajo el Babel de este
> proyecto un `import()` real sigue siendo un import dinámico nativo, que la
> VM de Jest no puede ejecutar sin `--experimental-vm-modules`: el diferido
> quedaría afirmado pero no verificado. Con `require`, Metro y Jest coinciden,
> y la prueba falla si alguien lo devuelve a un import estático.

### Lo que **no** se hizo: async routes de Expo Router

La tarea pedía "code splitting con Expo Router". Verificado contra la
documentación: **las async routes no funcionan en producción nativa**. La
documentación dice que al empaquetar para producción en nativo "all suspense
boundaries will be disabled", que "native production builds still load routes
synchronously" y que "async routes do not support native production apps yet";
en nativo siguen siendo experimentales y solo de desarrollo.

Activarlas habría dado un cambio visible en `app.json` y **ningún efecto** en
el build que la gente instala. El diferido del mapa es la versión de esa misma
idea que sí funciona en nativo.

---

## 5. Assets: variantes por densidad para el glow del splash

| Archivo | Tamaño | Dimensión |
| --- | --- | --- |
| `logo-glow.png` | **55 KB** | 201×201 |
| `logo-glow@2x.png` | 218 KB | 402×402 |
| `logo-glow@3x.png` | 324 KB | 604×604 (idéntico al original, byte a byte) |

El glow se dibuja a **201×201** (`styles.glow` en `animated-icon.tsx`) y era un
único archivo de 604×604 — es decir, el @3x servido a todas las densidades. Una
pantalla 1x descargaba 324 KB y **descomprimía 1,46 MB de píxeles** para pintar
un desenfoque de 201 puntos.

Con variantes, Metro resuelve la densidad por su cuenta y Android App Bundle
manda a cada dispositivo solo la suya:

| Densidad | Decode antes | Decode después |
| --- | --- | --- |
| 1x | 1,46 MB | **162 KB** |
| 2x | 1,46 MB | **646 KB** |
| 3x | 1,46 MB | 1,46 MB (sin cambio) |

Es el mecanismo propio de la plataforma para exactamente este caso, no una
compresión a ojo: el @3x no se tocó.

---

## 6. Lo que se decidió **no** tocar

**Los props de ventana de `FlatList`** (`windowSize`,
`maxToRenderPerBatch`, `removeClippedSubviews`).

La medición dice que la virtualización ya hace su trabajo: con 30 servicios
monta **10** filas, y con 40 mensajes monta **10** burbujas. Bajar
`windowSize` por debajo del default tiene una contrapartida visible —celdas en
blanco al scrollear rápido— y no hay ninguna medición aquí que diga cuánto se
ganaría a cambio.

Cambiar defaults con coste visible a cambio de una mejora no medida es
justo lo que este documento intenta no hacer.

**`inlineRequires: true` en Metro** es la palanca grande de arranque que queda
sin usar: diferiría la evaluación de *todos* los módulos, no solo del mapa.
Expo lo deja apagado por defecto, y encenderlo puede romper módulos cuyo orden
de evaluación importa — de formas que aparecen en runtime, no en los tests.
Necesita una prueba en dispositivo antes de tocarlo.

---

## 7. Dispositivo: arranque en frío y memoria

`tools/measure-device.sh` saca las dos cifras que el banco de Jest no puede
dar: `am start -W` para el arranque en frío (mediana de varias corridas, con
`force-stop` entre cada una, porque un arranque en caliente mide al window
manager y no a la app) y `dumpsys meminfo` para el PSS.

### Una medición que hubo que tirar

La primera corrida dio 5 839 ms de mediana y 161 MB de PSS. **No valen nada**:
el APK instalado era el *development build*, y una captura de pantalla mostró
que lo que estaba en pantalla era el lanzador del dev client esperando a
Metro — no ServiceHub.

Queda escrito porque es el error fácil de cometer aquí: `adb` responde, el
paquete existe, los números salen con buena pinta, y miden otra aplicación.
Las cifras de arranque solo significan algo sobre un **build de release**.

### Y un build de release que no llegó a existir

Para cifras que signifiquen algo hace falta un APK de release. En esta máquina
no se pudo construir:

```
ninja: error: manifest 'build.ninja' still dirty after 100 tries
```

La causa está en los avisos que lo preceden: las rutas de los objetos de CMake
superan el máximo de 250 caracteres de Windows, porque el repo vive en
`C:/Users/randy/Documents/PROJECTS/react-native-learning/servicehub` y debajo
cuelga `node_modules/react-native-reanimated/android/.cxx/RelWithDebInfo/...`.
Es el mismo problema que ya documenta `pnpm-workspace.yaml` para justificar
`nodeLinker: hoisted`; aquello resolvió una parte, no esta.

Dos intentos, 13 min 46 s y 2 min 9 s. El segundo acotado a `x86_64` —la ABI
del emulador— por si era cosa de arm64: **falló igual**, lo que descarta la
ABI y confirma la ruta.

Un tercer intento, desde un *junction* `C:\sh` que recorta ~55 caracteres de
cada ruta, **había pasado del punto donde fallaban los dos anteriores** cuando
se detuvo por otra razón. Queda sin terminar: no se sabe si habría llegado al
final, y este documento no lo va a dar por hecho.

**Así que no hay números de arranque ni de memoria.** El criterio de
aceptación los pide y no están. Lo que sí hay son los conteos de render y de
evaluación de módulos de las secciones anteriores, que se trasladan al
dispositivo tal cual.

Para conseguirlos hace falta, por orden de esfuerzo: mover el repo (o
construir a través de un junction corto), o construir en CI/EAS, donde las
rutas son de Linux y el límite no existe.

---

## 8. Lo que falta

- **`inlineRequires`**, previa prueba en dispositivo.
- Un **trace de Hermes** durante el tecleo, que es donde los renders ahorrados
  se convertirían en milisegundos. Requiere interacción manual con el
  profiler abierto.

# Testing: capas, cobertura y CI

Qué prueba cada capa, qué número significa qué, y qué hace el pipeline.

---

## 1. Las capas

| Capa | Dónde | Qué prueba | Qué cuesta |
| --- | --- | --- | --- |
| **Unitaria** | `__tests__/features/*/`, `server/__tests__/` | Lógica pura: mapeos, reglas, la cola, la aritmética de contraste | milisegundos |
| **Integración (app)** | `__tests__/integration/` | Pantalla → query → caso de uso → axios, con **MSW** de backend | segundos |
| **Integración (socket)** | `server/__tests__/chat-gateway*.test.ts` | Un Socket.IO **real** sobre TCP, con JWT reales | segundos |
| **E2E** | `e2e/` | La app de verdad, en un dispositivo, contra un backend de verdad | minutos |

La regla para elegir: **prueba en la capa más barata donde el fallo pueda
aparecer**. Un mapeo roto no necesita un emulador; un flujo entre pantallas no
se ve en una función pura.

---

## 2. El número de cobertura

### Lo que destapó medirlo bien

La app marcaba **86,65%** de sentencias. El número real era **69,38%**.

La diferencia: Jest solo instrumenta los archivos que alguna prueba importa.
Un archivo sin ninguna prueba no aparecía en el informe, así que **cuanto más
código quedaba sin probar, más subía el porcentaje**. Es lo contrario de para
lo que sirve el número.

Lo arregla `collectCoverageFrom` en `jest.config.js`: mide `src/**`, exista o
no una prueba que lo cargue.

### Lo que se excluye, y por qué

- **La frontera de plataforma** — `chat-socket.ts`, `stripe-checkout.ts`,
  `pick-avatar.ts`, `push-token.ts`, `image-picker.ts`… Cada uno existe para
  que el resto de la app no importe el módulo nativo que hay detrás, y **toda**
  prueba los sustituye por un doble a propósito. "Cubrirlos" sería afirmar que
  el SDK de otro funciona. Lo que importa de ellos es el contrato, y eso se
  cubre donde se usan los dobles.
- **Rutas** (`src/app/**`): re-exportan una pantalla en una línea.
- **Barriles** (`index.ts`) y **módulos de solo tipos**: no compilan a nada
  ejecutable.

### Los umbrales

En `jest.config.js`, y se aplican **por archivo**, no en promedio — un promedio
esconde un archivo al 0%, que es justo el que hay que encontrar.

| Qué | Sentencias / líneas / funciones | Ramas |
| --- | --- | --- |
| `domain/`, `stores/`, `lib/`, `queries/` de cada feature | **80%** | 50–70% |
| `shared/lib/`, `shared/stores/` | **80%** | 70% |
| El resto (pantallas y componentes) | 55–65% | 60% |

Las ramas van por debajo de las sentencias en todas partes. Lo que falta son
casi siempre `??` sobre campos que el servidor manda siempre; el listón está
donde fija el nivel de hoy en vez de donde se cumpliría escribiendo pruebas a
los valores por defecto.

> **Jest saca del pool global cualquier archivo que encaje con una clave de
> ruta.** Por eso el umbral `global` mide las pantallas y componentes
> sobrantes, no el proyecto entero.

### El punto ciego del servidor

El servidor marca **93,70%**, y ese número **no incluye la capa de
servicios**: `services/chat.ts`, `payments.ts`, `refunds.ts` y
`reservations.ts` no aparecen porque ninguna prueba los carga, y la cobertura
de Node es de V8 — solo ve lo que el proceso ejecutó.

No está maquillado, está **medido sobre otra cosa**. Probar esa capa necesita
un Mongo de verdad; el camino es un job de CI con un *service container*
`mongo:8`, que ya existe para el e2e. Es lo primero que haría la próxima
semana de testing.

---

## 3. CI

`.github/workflows/ci.yml` — en cada pull request y en cada push a `master` o
`develop`.

Una matriz de dos jobs, **app** y **server**, en vez de uno que haga las dos
cosas: tienen runtimes distintos, runners de pruebas distintos y formas
distintas de fallar, y un cuadrado rojo debería decir cuál mitad está rota sin
tener que abrirlo. `fail-fast: false` por lo mismo.

Cada job: `tsc` → `lint` → pruebas con cobertura. Los umbrales son la puerta:
por debajo del suelo, el paso falla ahí.

### Los lockfiles ahora se versionan

Estaban en `.gitignore` (`*-lock.yaml`). Sin ellos `--frozen-lockfile` no
tiene nada que congelar: cada ejecución resuelve de cero y una publicación
transitiva puede poner el pipeline en rojo sin que haya un commit detrás.

---

## 4. E2E con Detox

`.detoxrc.js`, `e2e/`, y `@config-plugins/detox` en `app.json` — el proyecto no
versiona `android/`, así que el cableado nativo lo mete el plugin durante
`expo prebuild`.

**Solo Android.** No hay entrada de iOS porque la máquina donde se desarrolla
es Windows, y una configuración que nadie puede ejecutar se pudre.

### En local

```bash
docker compose up -d            # el e2e habla con un backend de verdad
export E2E_EMAIL=... E2E_PASSWORD=...   # la suite inicia sesión de verdad
pnpm e2e:build                  # prebuild + gradle; tarda
pnpm e2e                        # contra el emulador que ya tengas abierto
```

Las credenciales salen del entorno y **no tienen valor por defecto**: una
contraseña de ejemplo en un archivo versionado es una contraseña en el
repositorio, por muy demo que sea la cuenta. En CI vienen de los secretos del
repositorio (`E2E_EMAIL`, `E2E_PASSWORD`, `E2E_JWT_SECRET`).

`android.attached.debug` usa el dispositivo que esté conectado, porque reiniciar
el emulador cuesta más que la prueba.

### En CI

`.github/workflows/e2e.yml`, **a demanda y de madrugada**, no en cada PR. Un
Detox necesita prebuild, Gradle y un emulador arrancado: veinte minutos con
suerte, y un emulador en un runner alquilado es lo más frágil de cualquier
pipeline. Bloquear cada PR con eso enseña a la gente a ignorar un cuadrado
rojo, que es peor que no tenerlo.

### El primer caso

Iniciar sesión, y el intento con la contraseña equivocada. Es el camino del
que dependen todos los demás, cruza todas las capas que las pruebas unitarias
sustituyen —teclado real, red real, SecureStore, el router— y si se rompe, lo
demás de la app da igual.

> **Sin ejecutar todavía.** La configuración y el primer caso están escritos y
> apuntan a `testID`s que existen, pero no se ha corrido un `detox test` de
> principio a fin: hace falta un build nativo completo. Hasta que alguien lo
> vea pasar, trátalo como código sin estrenar.

---

## 5. Cómo escribir una prueba aquí

- **`render`, `rerender`, `renderHook` y todo `fireEvent` son asíncronos** en
  Testing Library 14 y hay que esperarlos. Un `fireEvent` sin `await` deja
  abierto el scope de `act`, y a partir del segundo **todos los `render`
  posteriores de ese archivo montan un árbol vacío**. El fallo aparece lejos
  de la causa.
- **MSW** para integración: `__tests__/helpers/msw-server.ts`.
- **Dobles** en `__tests__/helpers/`: el socket de chat y un sistema de
  archivos en memoria. Un doble tiene que mentir lo menos posible — el del
  socket llamaba a `onReady` de forma síncrona cuando el real lo hace tras un
  viaje de red, y eso escondió un fallo real del vaciado de la cola.
- **El cliente de React Query** va con `gcTime: 0` salvo cuando se prueba un
  hook que escribe en una entrada que nadie observa: ahí hace falta
  `gcTime: Infinity` o React Query la recoge en el acto.

---

## 6. Lo que falta

- **La capa de servicios del backend**, con un `mongo:8` de service container.
  Es el punto ciego real.
- **Ejecutar el e2e** una primera vez.
- **iOS** en Detox, el día que haya un Mac.
- **Tamaños de toque y accesibilidad automatizada**; hoy solo está comprobado
  el contraste.

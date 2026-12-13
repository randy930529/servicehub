# Chat: escalado, resiliencia y qué hacer cuando falla

Cómo sobrevive el chat a una red mala, qué se rompe primero cuando crece, y
qué mirar cuando alguien dice "no me llegó el mensaje".

El código: `server/app/lib/sockets/chat-gateway.ts` (el socket),
`server/server.ts` (el proceso), `src/features/chat/lib/` (cliente, cola y
almacenamiento local).

---

## 1. La garantía

> **Un mensaje sale de la cola solo cuando el servidor dice que lo guardó.**

No cuando se entregó al socket, no cuando la pantalla lo pintó. *Guardado*. Todo
lo demás —la burbuja optimista, el backoff, el vaciado al reconectar— existe
para sostener esa frase.

De ahí salen las dos piezas que de verdad importan:

| Pieza | Dónde | Por qué |
| --- | --- | --- |
| `clientId` por mensaje | `lib/outbox.ts` → índice único en Mongo | Hace que un reintento sea *el mismo* mensaje y no uno nuevo |
| Cola persistida en disco | `lib/chat-storage.ts` | Sobrevive a que el sistema mate la app |

Sin el `clientId`, reintentar duplica. Sin la cola en disco, cerrar la app
pierde. Las dos juntas son lo que permite reconectar para siempre sin miedo.

---

## 2. Reconexión

El cliente **nunca deja de intentarlo** (`reconnectionAttempts: Infinity`), con
backoff exponencial de 1 s a 15 s y *jitter* del 50 %.

Antes se rendía a los cinco intentos, y estaba mal para un teléfono: el caso
normal no es "el servidor está caído", es un ascensor, un túnel o la pantalla
bloqueada. Un socket que se rinde a los dos minutos deja el chat muerto en
silencio, sin más salida que abandonar la pantalla.

El *jitter* no es decorativo: sin él, un servidor que vuelve recibe a todos los
teléfonos en el mismo milisegundo.

**Al reconectar hay que volver a entrar a la sala.** Socket.IO reconecta solo,
pero las salas son estado del servidor por conexión: un socket reconectado sin
`conversation:join` parece conectado y no recibe nada. Eso lo hace el handler
`connect`, y el `onReady` que dispara después es lo que vacía la cola.

---

## 3. Qué se rompe primero al crecer

En orden de cercanía:

### Un solo proceso (el límite de hoy)

`server.ts` monta Next y Socket.IO en el mismo puerto y en **un proceso**. Las
salas viven en memoria de ese proceso.

> **Con dos instancias detrás de un balanceador, el chat se parte en silencio.**
> Dos personas de la misma conversación conectadas a instancias distintas no se
> ven: cada `io.to(room)` solo alcanza a los sockets de *su* proceso. No hay
> error, no hay log. Simplemente no llega.

La salida estándar es el **adaptador de Redis**
(`@socket.io/redis-adapter`), que propaga los emits entre instancias. Hasta
entonces: **una sola instancia**, y si hay balanceador, *sticky sessions* por
WebSocket.

### El handshake

Cada conexión verifica un JWT y, al unirse, hace **una consulta a Mongo** para
comprobar la membresía. Con muchas reconexiones a la vez (un despliegue, una
caída de red masiva) eso es una ráfaga de consultas. El backoff con jitter lo
amortigua; si llegara a doler, el siguiente paso es cachear la membresía unos
segundos.

### La lista de conversaciones

`listConversations` trae 50 y no pagina. Para una persona está bien; si alguna
vez hay cuentas con cientos de hilos, pagina antes de que se note.

### El historial

`GET /api/conversations/:id/messages` sí pagina y la pantalla pide 50. El
índice `{conversation: 1, createdAt: -1}` es el que lo sostiene; si desaparece,
cada apertura de chat se vuelve un *collection scan*.

---

## 4. Offline

Qué guarda el dispositivo, en `Paths.document` (no en `cache`: el sistema borra
`cache` cuando necesita espacio, y un mensaje en cola que el teléfono tira es
justo lo que esto evita):

- **`chat/outbox.json`** — lo escrito y aún no confirmado, de todas las
  conversaciones.
- **`chat/messages-<id>.json`** — los últimos 50 mensajes **confirmados** de cada
  hilo, para que abrir un chat sin señal muestre la conversación y no un
  spinner.

Los pendientes no se guardan en el segundo archivo a propósito: están en la
cola, y escribirlos en los dos sitios los resucitaría como entregados tras un
reinicio.

### El ciclo completo

1. Escribes → entra en la cola y se pinta **antes** de tocar el socket.
2. Hay conexión → se envía; el ack trae el mensaje guardado y reemplaza la
   copia local (`settleMessage`, emparejando por `clientId`).
3. No hay conexión → se queda en cola, la burbuja dice *Enviando…* y la
   cabecera cuenta cuántos esperan.
4. Vuelve la conexión → `onReady` vacía la cola **en orden y de uno en uno**.
5. Después se refresca el historial y se **reconcilia**: lo que el servidor ya
   tiene sale de la cola, aunque su ack se hubiera perdido.

> El paso 5 es el que cierra el caso feo: *el servidor lo guardó y el ack se
> perdió*. Sin reconciliación ese mensaje se reenviaría en cada reconexión para
> siempre —inofensivo gracias a la idempotencia, pero mostrándose como
> pendiente eternamente.

Tras `MAX_ATTEMPTS` (5) intentos fallidos la burbuja pasa a **Sin enviar**. No
se borra: perder lo que alguien escribió nunca es la respuesta correcta.

---

## 5. Diagnóstico

### "No me llegó un mensaje"

1. **¿Está en Mongo?**
   ```js
   db.messages.find({ conversation: ObjectId("<id>") }).sort({ createdAt: -1 }).limit(5)
   ```
   - **Sí** → se guardó; el problema es la entrega. Sigue en 2.
   - **No** → nunca llegó. Mira la cola del emisor (paso 4).

2. **¿El receptor estaba en la sala?** Hoy un mensaje solo llega en vivo con el
   chat **abierto**: quien está en otra pantalla lo ve al refrescar la lista.
   No es un fallo, es el alcance de la parte 1. Empujar push cuando el
   destinatario no está en la sala es lo que falta.

3. **¿Hay más de una instancia del servidor?** Si la respuesta es sí, ya está:
   es el límite del apartado 3. Una sola instancia, o adaptador de Redis.

4. **La cola del emisor.** En un build de desarrollo, el archivo
   `chat/outbox.json` del dispositivo. Si el mensaje sigue ahí con `attempts`
   altos, nunca salió, y la pantalla ya lo decía.

### "Se ve dos veces"

Casi siempre es el `clientId` sin propagar. Comprueba que la respuesta trae
`clientId`:

```bash
curl -s localhost:3000/api/conversations/<id>/messages \
  -H "Authorization: Bearer <token>" | head -c 400
```

Si viene `"clientId": null` en un mensaje que este dispositivo envió, la copia
local nunca se retira y quedan dos burbujas.

### "Dice En línea pero no llega nada"

Socket reconectado sin volver a entrar a la sala. Mira que tras `connect` se
emita `conversation:join` y que su ack sea `{ok: true}`. Un `{ok:false}` ahí
significa que la membresía ya no se cumple: la conversación se borró, o el
token es de otro usuario.

---

## 6. Pruebas

- `server/__tests__/chat-gateway.test.ts` — un Socket.IO **real** sobre TCP con
  cliente real y JWTs reales; solo la persistencia es un doble. Cubre
  handshake, aislamiento de salas, acks, typing, acuses de lectura e
  idempotencia del envío.
- `server/__tests__/chat-stress.test.ts` — 8 salas hablando a la vez. Lo que
  busca es **cross-talk**, que una prueba de una sola sala no puede encontrar
  por construcción y que sería un incidente de privacidad, no un bug.
- `__tests__/features/chat/lib/outbox.test.ts` — las reglas de la cola, sin
  socket ni disco.
- `__tests__/integration/chat.test.tsx` — la pantalla con MSW y un doble del
  socket: historial, llegada en vivo, envío, cola sin señal y "visto".

> La prueba de carga corre en cada `pnpm test`, así que está dimensionada para
> terminar en segundos. Si alguna vez hace falta medir de verdad, súbele
> `ROOMS` y `MESSAGES_PER_ROOM` a mano; no está pensada como benchmark.

---

## 7. Lo que sigue sin hacer

- **Adaptador de Redis.** Es el requisito para más de una instancia, y el
  primer límite real.
- **Push cuando el destinatario no está en la sala.** La infraestructura existe
  desde la semana 11.
- **Socket a nivel de app**, para que un mensaje llegue sin tener el chat
  abierto.
- **Scroll infinito** del historial. El endpoint ya pagina.
- **Sin CORS en el socket**, igual que la API REST. Nativo funciona; un chat web
  necesita cambiar las dos cosas a la vez.

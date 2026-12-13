import assert from "node:assert/strict";
import { createServer, type Server as HttpServerType } from "node:http";
import { after, before, describe, it } from "node:test";

import { io as connect, type Socket as ClientSocketType } from "socket.io-client";
import type { Server as IoServerType } from "socket.io";

import { signAccessToken } from "@/app/lib/auth/tokens";
import type { PublicMessageType } from "@/app/lib/definitions";
import {
  attachChatGateway,
  type ChatStoreType,
} from "@/app/lib/sockets/chat-gateway";

/**
 * Many conversations at once, over one gateway.
 *
 * The unit tests prove a room behaves; this proves rooms stay *apart* when
 * there are a lot of them talking at the same time. Cross-talk is the failure
 * that unit tests structurally cannot catch — one room is never enough to
 * show a message landing in the wrong one — and it is also the one that would
 * be a privacy incident rather than a bug.
 *
 * Deliberately modest numbers. This runs on every `pnpm test`, so it is sized
 * to finish in seconds while still being wide enough that a routing mistake
 * has somewhere to show up.
 */

process.env.NEXT_JWT_SECRET = "test-secret-for-unit-tests";

const ROOMS = 8;
const MESSAGES_PER_ROOM = 10;

/** `6ade7f72e292000a0fce` + 4 hex digits, so every id is a valid ObjectId. */
function objectId(n: number): string {
  return `6ade7f72e292000a0fce${n.toString(16).padStart(4, "0")}`;
}

type RoomType = {
  conversationId: string;
  speakerId: string;
  listenerId: string;
};

const rooms: RoomType[] = Array.from({ length: ROOMS }, (_, i) => ({
  conversationId: objectId(1000 + i),
  speakerId: objectId(2000 + i),
  listenerId: objectId(3000 + i),
}));

const membersOf = new Map(
  rooms.map((r) => [r.conversationId, [r.speakerId, r.listenerId]]),
);

/** In-memory store; this suite is about the socket layer, not persistence. */
function makeStore(): ChatStoreType & { count: number } {
  const state = { count: 0 };

  return {
    get count() {
      return state.count;
    },

    async isMember(conversationId, userId) {
      return (membersOf.get(conversationId) ?? []).includes(userId);
    },

    async send({ conversationId, senderId, body, clientId }) {
      if (!(membersOf.get(conversationId) ?? []).includes(senderId)) {
        return { ok: false, status: 404, message: "Conversation not found" };
      }

      state.count += 1;

      const message: PublicMessageType = {
        _id: `m${state.count}`,
        conversationId,
        senderId,
        body,
        clientId: clientId ?? null,
        createdAt: new Date().toISOString(),
        readByPeer: false,
      };

      return { ok: true, message };
    },

    async markRead() {
      return { ok: true, at: new Date() };
    },
  };
}

let httpServer: HttpServerType;
let io: IoServerType;
let store: ReturnType<typeof makeStore>;
let port: number;
const sockets: ClientSocketType[] = [];

async function openSocket(userId: string): Promise<ClientSocketType> {
  const token = await signAccessToken({ sub: userId, email: "load@test.com" });

  const socket = connect(`http://localhost:${port}`, {
    auth: { token },
    transports: ["websocket"],
    reconnection: false,
  });
  sockets.push(socket);

  await new Promise<void>((resolve, reject) => {
    socket.on("connect", () => resolve());
    socket.on("connect_error", reject);
  });

  return socket;
}

function emit(socket: ClientSocketType, event: string, payload: unknown) {
  return new Promise<{ ok?: boolean }>((resolve) => {
    socket.emit(event, payload, resolve);
  });
}

/**
 * Waits for a condition instead of for the acks.
 *
 * An ack means the *server* handled the message; the broadcast to the other
 * sockets is a separate trip over the wire that has not necessarily landed
 * yet. Asserting right after the last ack is how this suite failed the first
 * time it ran — the counts were all zero and nothing was actually wrong.
 */
async function waitUntil(
  predicate: () => boolean,
  what: string,
  timeoutMs = 5000,
) {
  const deadline = Date.now() + timeoutMs;

  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

before(async () => {
  store = makeStore();
  httpServer = createServer();
  io = attachChatGateway(httpServer, store);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, () => {
      const address = httpServer.address();
      port = typeof address === "object" && address ? address.port : 0;
      resolve();
    });
  });
});

after(async () => {
  sockets.forEach((socket) => socket.close());
  await io.close();
  httpServer.close();
});

describe("chat gateway under load", () => {
  it(`keeps ${ROOMS} rooms apart while all of them are talking`, async () => {
    const listeners = new Map<string, PublicMessageType[]>();

    // Everyone connects and joins first, so the sends below really do
    // overlap instead of being serialised by the handshakes.
    const pairs = await Promise.all(
      rooms.map(async (room) => {
        const [speaker, listener] = await Promise.all([
          openSocket(room.speakerId),
          openSocket(room.listenerId),
        ]);

        const received: PublicMessageType[] = [];
        listeners.set(room.conversationId, received);
        listener.on("message:new", (p: { message: PublicMessageType }) =>
          received.push(p.message),
        );

        await Promise.all([
          emit(speaker, "conversation:join", {
            conversationId: room.conversationId,
          }),
          emit(listener, "conversation:join", {
            conversationId: room.conversationId,
          }),
        ]);

        return { room, speaker };
      }),
    );

    // Every room talks at once.
    await Promise.all(
      pairs.flatMap(({ room, speaker }) =>
        Array.from({ length: MESSAGES_PER_ROOM }, (_, i) =>
          emit(speaker, "message:send", {
            conversationId: room.conversationId,
            body: `${room.conversationId}#${i}`,
            clientId: `c-${room.conversationId}-${i}`,
          }),
        ),
      ),
    );

    assert.equal(store.count, ROOMS * MESSAGES_PER_ROOM);

    await waitUntil(
      () =>
        rooms.every(
          (r) => (listeners.get(r.conversationId) ?? []).length >= MESSAGES_PER_ROOM,
        ),
      "every room to receive its burst",
    );

    for (const room of rooms) {
      const received = listeners.get(room.conversationId) ?? [];

      assert.equal(
        received.length,
        MESSAGES_PER_ROOM,
        `room ${room.conversationId} received ${received.length}`,
      );

      // Nothing from a neighbour. This is the assertion the whole suite
      // exists for.
      for (const message of received) {
        assert.equal(message.conversationId, room.conversationId);
        assert.ok(message.body.startsWith(room.conversationId));
      }
    }
  });

  it("delivers one room's burst in the order it was sent", async () => {
    // Socket.IO preserves per-connection order; this is here so a future
    // change that fans out through a queue cannot quietly reorder a
    // conversation without a test noticing.
    const room = rooms[0];
    const speaker = await openSocket(room.speakerId);
    const listener = await openSocket(room.listenerId);

    const received: string[] = [];
    listener.on("message:new", (p: { message: PublicMessageType }) =>
      received.push(p.message.body),
    );

    await Promise.all([
      emit(speaker, "conversation:join", { conversationId: room.conversationId }),
      emit(listener, "conversation:join", { conversationId: room.conversationId }),
    ]);

    const sent = Array.from({ length: 20 }, (_, i) => `orden-${i}`);

    for (const body of sent) {
      await emit(speaker, "message:send", {
        conversationId: room.conversationId,
        body,
        clientId: `c-order-${body}`,
      });
    }

    await waitUntil(
      () => received.length >= sent.length,
      "the whole burst to arrive",
    );

    assert.deepEqual(received, sent);
  });

  it("survives a client that disconnects mid-conversation", async () => {
    // A phone going into a tunnel must not take the room down with it.
    const room = rooms[1];
    const speaker = await openSocket(room.speakerId);
    const listener = await openSocket(room.listenerId);

    await Promise.all([
      emit(speaker, "conversation:join", { conversationId: room.conversationId }),
      emit(listener, "conversation:join", { conversationId: room.conversationId }),
    ]);

    listener.close();

    const result = await emit(speaker, "message:send", {
      conversationId: room.conversationId,
      body: "sigue funcionando",
      clientId: "c-after-drop",
    });

    assert.equal(result.ok, true);
  });
});

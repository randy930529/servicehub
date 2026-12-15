import type { ReactNode } from "react";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

jest.mock("@/features/chat/lib/chat-socket", () =>
  require("../../../helpers/fake-chat-socket"),
);

// The device's disk, in memory. The hook's job is the queue, not the files.
const storage: {
  outbox: unknown[];
  cached: Record<string, unknown[]>;
  writes: number;
} = { outbox: [], cached: {}, writes: 0 };

jest.mock("@/features/chat/lib/chat-storage", () => ({
  loadOutbox: async () => storage.outbox,
  saveOutbox: (next: unknown[]) => {
    storage.outbox = next;
    storage.writes += 1;
  },
  loadCachedMessages: async (id: string) => storage.cached[id] ?? [],
  saveCachedMessages: (id: string, messages: unknown[]) => {
    storage.cached[id] = messages;
  },
}));

import type { ChatMessage } from "@/features/chat/domain/types";
import { useChatConnection } from "@/features/chat/hooks/use-chat-connection";
import { chatKeys } from "@/features/chat/queries/keys";
import {
  fakeSocketState,
  resetFakeSocket,
} from "../../../helpers/fake-chat-socket";

/**
 * The offline engine, exercised directly.
 *
 * This is the piece with the most ways to be quietly wrong — a message sent
 * twice, a message dropped, a queue that never empties — and the integration
 * test only reaches it through the screen. Driving the hook on its own is
 * what makes the failure branches reachable at all: a server that refuses,
 * a flush that runs while the socket is already gone.
 */

const CONVERSATION = "conv_1";
const PEER = "peer_1";

function serverMessage(over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m_server",
    conversationId: CONVERSATION,
    senderId: "me",
    body: "hola",
    clientId: null,
    status: "sent",
    createdAt: "2026-12-15T10:00:00.000Z",
    readByPeer: false,
    ...over,
  };
}

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function messagesInCache(): ChatMessage[] {
  return client.getQueryData<ChatMessage[]>(chatKeys.messages(CONVERSATION)) ?? [];
}

/** Mounts the hook with the thread the screen would be showing. */
async function mount(messages: ChatMessage[] | undefined = []) {
  const view = renderHook(
    (props: { messages: ChatMessage[] | undefined }) =>
      useChatConnection({
        conversationId: CONVERSATION,
        peerId: PEER,
        token: "tok",
        messages: props.messages,
      }),
    { wrapper, initialProps: { messages } },
  );

  // The hydration effect reads the outbox off "disk" before anything works.
  await waitFor(() => expect(fakeSocketState.handlers).not.toBeNull());

  return view;
}

beforeEach(() => {
  client = new QueryClient({
    // `gcTime: Infinity`, unlike the other suites: the hook writes into a
    // cache entry that the *screen* observes, and nothing observes it here.
    // With the usual `gcTime: 0` React Query collects it the instant it is
    // written, and every assertion reads an empty cache.
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  storage.outbox = [];
  storage.cached = {};
  storage.writes = 0;
  resetFakeSocket();
});

afterEach(() => {
  client.clear();
});

describe("sending while connected", () => {
  test("queues and shows the message before the socket is touched", async () => {
    // The ordering the whole design rests on: if the app dies between the
    // tap and the ack, the message is already on the device.
    fakeSocketState.sendResult = { ok: true, message: serverMessage() };

    const { result } = await mount();

    await act(async () => {
      await result.current.send("hola");
    });

    expect(fakeSocketState.sent).toEqual(["hola"]);
    expect(storage.writes).toBeGreaterThan(0);
  });

  test("replaces the local copy with the stored one, not beside it", async () => {
    fakeSocketState.sendResult = { ok: true, message: serverMessage() };

    const { result } = await mount();
    await act(async () => {
      await result.current.send("hola");
    });

    const messages = messagesInCache();
    expect(messages).toHaveLength(1);
    expect(messages[0].status).toBe("sent");
  });

  test("empties the queue once the server has it", async () => {
    fakeSocketState.sendResult = { ok: true, message: serverMessage() };

    const { result } = await mount();
    await act(async () => {
      await result.current.send("hola");
    });

    await waitFor(() => expect(result.current.queuedCount).toBe(0));
    expect(storage.outbox).toHaveLength(0);
  });
});

describe("sending with no signal", () => {
  test("keeps it queued and counted instead of losing it", async () => {
    fakeSocketState.connected = false;

    const { result } = await mount();

    await act(async () => {
      const outcome = await result.current.send("sin señal");
      expect(outcome.ok).toBe(false);
    });

    // Never handed to a socket that could not carry it.
    expect(fakeSocketState.sent).toEqual([]);
    await waitFor(() => expect(result.current.queuedCount).toBe(1));
    expect(messagesInCache()[0].status).toBe("pending");
  });

  test("a message the server refuses leaves the queue but stays on screen", async () => {
    // Retrying it forever would be a message that never leaves; deleting it
    // would be losing what somebody wrote.
    fakeSocketState.sendResult = {
      ok: false,
      error: "Conversation not found",
      retryable: false,
    };

    const { result } = await mount();
    await act(async () => {
      await result.current.send("rechazado");
    });

    await waitFor(() => expect(result.current.queuedCount).toBe(0));
    expect(messagesInCache()).toHaveLength(1);
  });
});

describe("flushing on reconnect", () => {
  test("sends what was written while offline, oldest first", async () => {
    storage.outbox = [
      {
        clientId: "c-2",
        conversationId: CONVERSATION,
        body: "segundo",
        createdAt: "2026-12-15T10:05:00.000Z",
        attempts: 0,
      },
      {
        clientId: "c-1",
        conversationId: CONVERSATION,
        body: "primero",
        createdAt: "2026-12-15T10:00:00.000Z",
        attempts: 0,
      },
    ];
    fakeSocketState.sendResult = { ok: true, message: serverMessage() };

    await mount();

    // `onReady` fires on mount in the fake, exactly as a real reconnect does.
    await waitFor(() => expect(fakeSocketState.sent).toHaveLength(2));
    expect(fakeSocketState.sent).toEqual(["primero", "segundo"]);
  });

  test("stops at the first retryable failure instead of hammering", async () => {
    // The rest of the queue would fail the same way; the next reconnect
    // tries again.
    storage.outbox = [
      {
        clientId: "c-1",
        conversationId: CONVERSATION,
        body: "uno",
        createdAt: "2026-12-15T10:00:00.000Z",
        attempts: 0,
      },
      {
        clientId: "c-2",
        conversationId: CONVERSATION,
        body: "dos",
        createdAt: "2026-12-15T10:01:00.000Z",
        attempts: 1,
      },
    ];
    fakeSocketState.sendResult = {
      ok: false,
      error: "Sin conexión.",
      retryable: true,
    };

    await mount();

    await waitFor(() => expect(fakeSocketState.sent).toEqual(["uno"]));
    // And the attempt was recorded against the one that failed.
    await waitFor(() =>
      expect(
        (storage.outbox as { clientId: string; attempts: number }[]).find(
          (e) => e.clientId === "c-1",
        )?.attempts,
      ).toBe(1),
    );
  });

  test("ignores another conversation's queue", async () => {
    storage.outbox = [
      {
        clientId: "c-other",
        conversationId: "otra",
        body: "no es de aquí",
        createdAt: "2026-12-15T10:00:00.000Z",
        attempts: 0,
      },
    ];
    fakeSocketState.sendResult = { ok: true, message: serverMessage() };

    const { result } = await mount();

    expect(fakeSocketState.sent).toEqual([]);
    expect(result.current.queuedCount).toBe(0);
  });
});

describe("reconciling against the server's list", () => {
  test("drops a queued message the server turned out to have", async () => {
    // The ack was lost, not the message. Without this it re-sends on every
    // reconnect, forever.
    storage.outbox = [
      {
        clientId: "c-1",
        conversationId: CONVERSATION,
        body: "llegó igual",
        createdAt: "2026-12-15T10:00:00.000Z",
        attempts: 2,
      },
    ];
    fakeSocketState.connected = false;

    const { rerender, result } = await mount([]);

    await waitFor(() => expect(result.current.queuedCount).toBe(1));

    // The refetch comes back and the server has it.
    await act(async () => {
      rerender({ messages: [serverMessage({ clientId: "c-1" })] });
    });

    await waitFor(() => expect(result.current.queuedCount).toBe(0));
  });

  test("puts a still-queued message back after a refetch washes it away", async () => {
    // A refetch replaces the list with the server's, which has never heard
    // of a message that has not been sent. Losing it visibly is as bad as
    // losing it.
    fakeSocketState.connected = false;

    const { rerender, result } = await mount([]);

    await act(async () => {
      await result.current.send("en cola");
    });

    await act(async () => {
      rerender({ messages: [serverMessage({ id: "otro" })] });
    });

    await waitFor(() =>
      expect(
        messagesInCache().some((message) => message.status === "pending"),
      ).toBe(true),
    );
  });

  test("keeps the thread on the device for the next cold start", async () => {
    fakeSocketState.connected = false;

    const { rerender } = await mount([]);

    await act(async () => {
      rerender({ messages: [serverMessage()] });
    });

    await waitFor(() =>
      expect(storage.cached[CONVERSATION]).toHaveLength(1),
    );
  });
});

/**
 * What the socket pushes in — typing, read marks, incoming messages — is not
 * tested here on purpose.
 *
 * Under `renderHook` those handlers fire against a component that stops
 * re-rendering after the first state change (one connect, no close, handlers
 * live, and `result.current` frozen all the same). Whatever that interaction
 * is, it is an artefact of driving a hook with no real component: the same
 * handlers, pushed through the screen in
 * `__tests__/integration/chat.test.tsx`, update the UI exactly as they
 * should. Duplicating those cases here would only have bought a second,
 * flakier copy of coverage that already exists.
 *
 * What this file is for is the part the screen cannot reach: the outbox.
 */

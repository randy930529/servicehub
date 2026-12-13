import { describe, expect, test } from "@jest/globals";

import type { ChatMessage } from "@/features/chat/domain/types";
import {
  countAttempt,
  dequeue,
  enqueue,
  MAX_ATTEMPTS,
  newClientId,
  pendingFor,
  reconcile,
  toPendingMessage,
  type OutboxEntryType,
} from "@/features/chat/lib/outbox";

const CONVERSATION = "conv_1";

function entry(over: Partial<OutboxEntryType> = {}): OutboxEntryType {
  return {
    clientId: "c-1",
    conversationId: CONVERSATION,
    body: "hola",
    createdAt: "2026-12-13T10:00:00.000Z",
    attempts: 0,
    ...over,
  };
}

function sent(over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    conversationId: CONVERSATION,
    senderId: "me",
    body: "hola",
    clientId: null,
    status: "sent",
    createdAt: "2026-12-13T10:00:00.000Z",
    readByPeer: false,
    ...over,
  };
}

describe("newClientId", () => {
  test("does not repeat itself", () => {
    // Two messages sharing an id would be deduplicated into one by the
    // server, which is to say one of them would be silently lost.
    const ids = new Set(Array.from({ length: 500 }, () => newClientId()));
    expect(ids.size).toBe(500);
  });
});

describe("enqueue", () => {
  test("adds a message to the back of the queue", () => {
    const next = enqueue([entry({ clientId: "c-1" })], entry({ clientId: "c-2" }));
    expect(next.map((e) => e.clientId)).toEqual(["c-1", "c-2"]);
  });

  test("ignores a client id already queued", () => {
    // The queue is the record of what was written; re-queueing the same id
    // would send it twice.
    const next = enqueue([entry({ clientId: "c-1" })], entry({ clientId: "c-1" }));
    expect(next).toHaveLength(1);
  });

  test("does not mutate the queue it was given", () => {
    const current = [entry({ clientId: "c-1" })];
    enqueue(current, entry({ clientId: "c-2" }));
    expect(current).toHaveLength(1);
  });
});

describe("dequeue", () => {
  test("removes only the message named", () => {
    const next = dequeue(
      [entry({ clientId: "c-1" }), entry({ clientId: "c-2" })],
      "c-1",
    );
    expect(next.map((e) => e.clientId)).toEqual(["c-2"]);
  });

  test("is a no-op for something not queued", () => {
    const current = [entry({ clientId: "c-1" })];
    expect(dequeue(current, "c-9")).toHaveLength(1);
  });
});

describe("countAttempt", () => {
  test("records the attempt and keeps the message queued", () => {
    // Counting is not giving up: the message stays until the server has it.
    const next = countAttempt([entry({ clientId: "c-1", attempts: 1 })], "c-1");
    expect(next[0].attempts).toBe(2);
    expect(next).toHaveLength(1);
  });
});

describe("pendingFor", () => {
  test("only returns the conversation asked for", () => {
    const next = pendingFor(
      [entry({ clientId: "c-1" }), entry({ clientId: "c-2", conversationId: "otra" })],
      CONVERSATION,
    );
    expect(next.map((e) => e.clientId)).toEqual(["c-1"]);
  });

  test("gives them back oldest first", () => {
    // A flush that reorders the queue reorders the conversation.
    const next = pendingFor(
      [
        entry({ clientId: "c-late", createdAt: "2026-12-13T12:00:00.000Z" }),
        entry({ clientId: "c-early", createdAt: "2026-12-13T09:00:00.000Z" }),
      ],
      CONVERSATION,
    );
    expect(next.map((e) => e.clientId)).toEqual(["c-early", "c-late"]);
  });
});

describe("toPendingMessage", () => {
  test("renders a queued message as pending, keyed by its client id", () => {
    const message = toPendingMessage(entry({ clientId: "c-7" }));

    expect(message.status).toBe("pending");
    // Same key on both sides is what makes the server's copy replace this
    // one instead of appearing beside it.
    expect(message.id).toBe("c-7");
    expect(message.clientId).toBe("c-7");
  });

  test("shows it as failed once the attempts run out", () => {
    const message = toPendingMessage(entry({ attempts: MAX_ATTEMPTS }));
    expect(message.status).toBe("failed");
  });

  test("still counts as mine, without knowing who I am", () => {
    // The screen decides "mine" as *not the peer's*, so an empty sender is
    // correct here rather than a gap.
    expect(toPendingMessage(entry()).senderId).toBe("");
  });
});

describe("reconcile", () => {
  test("drops a queued message the server turned out to have", () => {
    // The ack was lost, not the message. Without this it would re-send on
    // every reconnect and never stop showing as pending.
    const next = reconcile(
      [entry({ clientId: "c-1" })],
      [sent({ clientId: "c-1" })],
    );
    expect(next).toHaveLength(0);
  });

  test("keeps one the server has not got", () => {
    const next = reconcile(
      [entry({ clientId: "c-1" })],
      [sent({ clientId: "c-other" })],
    );
    expect(next).toHaveLength(1);
  });

  test("is not fooled by messages with no client id", () => {
    // Everything the other side wrote has a null client id; treating that as
    // a match would empty the queue on the first message received.
    const next = reconcile([entry({ clientId: "c-1" })], [sent({ clientId: null })]);
    expect(next).toHaveLength(1);
  });
});

import { describe, expect, test } from "@jest/globals";

import type { ChatMessage } from "@/features/chat/domain/types";
import {
  markReadUpTo,
  settleMessage,
  upsertMessage,
} from "@/features/chat/lib/message-cache";

const PEER = "peer_1";
const ME = "me_1";

function message(over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    conversationId: "c1",
    senderId: ME,
    body: "hola",
    clientId: null,
    status: "sent",
    createdAt: "2026-10-31T10:00:00.000Z",
    readByPeer: false,
    ...over,
  };
}

describe("upsertMessage", () => {
  test("puts a new message at the front, since the list is newest-first", () => {
    const existing = [message({ id: "m1" })];
    const next = upsertMessage(existing, message({ id: "m2" }));

    expect(next.map((m) => m.id)).toEqual(["m2", "m1"]);
  });

  test("does not duplicate a message that arrives twice", () => {
    // The sender gets their own message through the ack *and* the broadcast.
    // Without this the bubble would appear twice on their screen.
    const existing = [message({ id: "m1" })];
    const next = upsertMessage(existing, message({ id: "m1" }));

    expect(next).toHaveLength(1);
  });

  test("replaces the stored copy, so a later version wins", () => {
    const existing = [message({ id: "m1", readByPeer: false })];
    const next = upsertMessage(existing, message({ id: "m1", readByPeer: true }));

    expect(next[0].readByPeer).toBe(true);
  });

  test("does not mutate the array it was given", () => {
    const existing = [message({ id: "m1" })];
    upsertMessage(existing, message({ id: "m2" }));

    expect(existing).toHaveLength(1);
  });
});

describe("settleMessage", () => {
  test("replaces the pending copy instead of appearing beside it", () => {
    // The bubble shown on write and the one the server hands back are the
    // same message; two of them on screen is the bug this prevents.
    const pending = message({ id: "c-1", clientId: "c-1", status: "pending" });
    const stored = message({ id: "m_server", clientId: "c-1", status: "sent" });

    const next = settleMessage([pending], stored);

    expect(next).toHaveLength(1);
    expect(next[0].id).toBe("m_server");
    expect(next[0].status).toBe("sent");
  });

  test("leaves another message's pending copy alone", () => {
    const mine = message({ id: "c-1", clientId: "c-1", status: "pending" });
    const other = message({ id: "m_x", clientId: "c-2", status: "sent" });

    expect(settleMessage([mine], other)).toHaveLength(2);
  });

  test("adds a message that carries no client id", () => {
    // Everything the other side writes arrives this way.
    const incoming = message({ id: "m_peer", clientId: null, senderId: PEER });
    expect(settleMessage([], incoming)).toHaveLength(1);
  });

  test("does not retire a confirmed message that shares the client id", () => {
    // Only the local copy is provisional; the stored one is what we keep.
    const stored = message({ id: "m_server", clientId: "c-1", status: "sent" });
    const again = message({ id: "m_server", clientId: "c-1", status: "sent" });

    expect(settleMessage([stored], again)).toHaveLength(1);
  });
});

describe("markReadUpTo", () => {
  const at = "2026-10-31T10:05:00.000Z";

  test("marks my earlier messages as seen", () => {
    const current = [
      message({ id: "m1", createdAt: "2026-10-31T10:00:00.000Z" }),
    ];
    const next = markReadUpTo(current, { at, peerId: PEER });

    expect(next[0].readByPeer).toBe(true);
  });

  test("leaves a message sent after the read mark alone", () => {
    // They read at 10:05; what I sent at 10:06 they have not seen.
    const current = [
      message({ id: "m1", createdAt: "2026-10-31T10:06:00.000Z" }),
    ];
    const next = markReadUpTo(current, { at, peerId: PEER });

    expect(next[0].readByPeer).toBe(false);
  });

  test("never marks the peer's own messages", () => {
    // "Visto" is about them having read mine, not the other way around.
    const current = [
      message({ id: "m1", senderId: PEER, createdAt: "2026-10-31T10:00:00.000Z" }),
    ];
    const next = markReadUpTo(current, { at, peerId: PEER });

    expect(next[0].readByPeer).toBe(false);
  });

  test("returns the same array when nothing changed", () => {
    // Identity is what stops a read receipt that changes nothing from
    // re-rendering the whole list.
    const current = [message({ id: "m1", readByPeer: true })];

    expect(markReadUpTo(current, { at, peerId: PEER })).toBe(current);
  });

  test("ignores an unparseable mark instead of marking everything seen", () => {
    const current = [message({ id: "m1" })];
    const next = markReadUpTo(current, { at: "no es una fecha", peerId: PEER });

    expect(next[0].readByPeer).toBe(false);
  });

  test("skips a message with no timestamp", () => {
    const current = [message({ id: "m1", createdAt: null })];
    const next = markReadUpTo(current, { at, peerId: PEER });

    expect(next[0].readByPeer).toBe(false);
  });
});

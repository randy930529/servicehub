import type { ChatMessage } from "../domain/types";

/**
 * The outbox: messages written but not yet acknowledged by the server.
 *
 * Pure functions over a plain array, so the queueing rules can be tested
 * without a socket, a filesystem or a phone in a tunnel — which is the only
 * way to actually exercise them, since the interesting cases are all failures
 * that are hard to stage live.
 *
 * The invariant everything else leans on: **an entry stays queued until the
 * server says it stored it.** Not until it was sent — sent and stored are
 * different, and the gap between them is exactly where messages get lost.
 */

export type OutboxEntryType = {
  /**
   * The id this message carries from birth. It is what lets a retry be
   * recognised as the same message instead of becoming a second one, so it
   * must be generated once, here, and never regenerated on retry.
   */
  clientId: string;
  conversationId: string;
  body: string;
  /** ISO 8601. Used to order the flush and to render the pending bubble. */
  createdAt: string;
  /**
   * How many times sending it has come back without a confirmation. Kept so
   * a message that can never be delivered can eventually be shown as failed
   * rather than spinning forever.
   */
  attempts: number;
};

/**
 * After this many failed attempts a queued message is shown as failed.
 *
 * It does not get dropped — losing what someone wrote is never the right
 * answer — it just stops claiming it is still on its way.
 */
export const MAX_ATTEMPTS = 5;

/** Random enough for a per-device queue; it never has to be unguessable. */
export function newClientId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `c-${Date.now().toString(36)}-${random}`;
}

export function enqueue(
  outbox: OutboxEntryType[],
  entry: OutboxEntryType,
): OutboxEntryType[] {
  // Same id twice means the caller retried a send that was already queued;
  // the queue is the record, so the first one wins.
  if (outbox.some((e) => e.clientId === entry.clientId)) return outbox;
  return [...outbox, entry];
}

export function dequeue(
  outbox: OutboxEntryType[],
  clientId: string,
): OutboxEntryType[] {
  return outbox.filter((entry) => entry.clientId !== clientId);
}

/** Records a failed attempt, leaving the message queued. */
export function countAttempt(
  outbox: OutboxEntryType[],
  clientId: string,
): OutboxEntryType[] {
  return outbox.map((entry) =>
    entry.clientId === clientId
      ? { ...entry, attempts: entry.attempts + 1 }
      : entry,
  );
}

/** Everything still waiting for one conversation, oldest first. */
export function pendingFor(
  outbox: OutboxEntryType[],
  conversationId: string,
): OutboxEntryType[] {
  return outbox
    .filter((entry) => entry.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Renders a queued entry as a message, so the thread shows what was written
 * the moment it is written rather than when the network agrees.
 *
 * `senderId` is empty on purpose: the screen decides "mine" as *not the
 * peer's*, so a queued message is mine without needing to know who I am.
 */
export function toPendingMessage(entry: OutboxEntryType): ChatMessage {
  return {
    // The client id doubles as the message id until the server gives it one.
    // That is what makes the swap on ack a replacement instead of a second
    // bubble.
    id: entry.clientId,
    clientId: entry.clientId,
    conversationId: entry.conversationId,
    senderId: "",
    body: entry.body,
    createdAt: entry.createdAt,
    readByPeer: false,
    status: entry.attempts >= MAX_ATTEMPTS ? "failed" : "pending",
  };
}

/**
 * Drops the local copies of messages the server has since confirmed.
 *
 * Called after a reconnect refetches history: anything in the queue whose
 * client id now appears in the server's list made it through and the ack was
 * what got lost. Without this, a message delivered once would sit in the
 * outbox forever, re-sent on every reconnect — harmless thanks to the
 * server's idempotency, but it would never stop showing as pending.
 */
export function reconcile(
  outbox: OutboxEntryType[],
  confirmed: ChatMessage[],
): OutboxEntryType[] {
  const delivered = new Set(
    confirmed.map((message) => message.clientId).filter(Boolean),
  );

  return outbox.filter((entry) => !delivered.has(entry.clientId));
}

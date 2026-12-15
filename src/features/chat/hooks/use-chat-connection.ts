import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ChatConnectionStatus, ChatMessage } from "../domain/types";
import {
  connectToConversation,
  TYPING_TIMEOUT_MS,
  type ChatConnectionType,
  type SendResultType,
} from "../lib/chat-socket";
import {
  loadCachedMessages,
  loadOutbox,
  saveCachedMessages,
  saveOutbox,
} from "../lib/chat-storage";
import { markReadUpTo, settleMessage, upsertMessage } from "../lib/message-cache";
import {
  countAttempt,
  dequeue,
  enqueue,
  newClientId,
  pendingFor,
  reconcile,
  toPendingMessage,
  type OutboxEntryType,
} from "../lib/outbox";
import { chatKeys } from "../queries/keys";

export type UseChatConnectionInput = {
  conversationId: string;
  /** The other person. Everything not from them is mine. */
  peerId: string;
  /** Current access token. Changing it does **not** reconnect. */
  token: string | null;
  /**
   * The thread as the screen currently sees it. Passed in rather than read
   * back out of the cache so persisting and reconciling can hang off the one
   * value that actually changes.
   */
  messages: ChatMessage[] | undefined;
};

export type UseChatConnectionResultType = {
  status: ChatConnectionStatus;
  isPeerTyping: boolean;
  /** Messages written but not yet stored by the server. */
  queuedCount: number;
  send(body: string): Promise<SendResultType>;
  setTyping(isTyping: boolean): void;
};

/**
 * Binds one conversation's socket, its outbox and the React Query cache.
 *
 * The rule the whole thing is built around: **a message leaves the queue only
 * when the server says it stored it.** Not when it was handed to the socket,
 * not when the sheet closed — stored. Everything else here (the optimistic
 * bubble, the flush on reconnect, the reconcile against refetched history) is
 * in service of that one sentence.
 */
export function useChatConnection({
  conversationId,
  peerId,
  token,
  messages,
}: UseChatConnectionInput): UseChatConnectionResultType {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<ChatConnectionStatus>("connecting");
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);

  const connectionRef = useRef<ChatConnectionType | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outboxRef = useRef<OutboxEntryType[]>([]);
  /** One flush at a time: a reconnect storm must not send everything twice. */
  const flushing = useRef(false);
  /**
   * Resolves once the queue has been read off the device.
   *
   * The socket can be ready before the disk is: `onReady` fires after a
   * network round trip, the hydration read after a filesystem one, and
   * neither waits for the other. Without this the flush on connect looked at
   * an empty queue and did nothing — so a message written before the app was
   * killed sat there until the *next* reconnect, which on a good network may
   * never come.
   */
  const hydrated = useRef<Promise<void> | null>(null);

  /**
   * The token is read through a ref so a rotation does not tear the socket
   * down: the connection is still valid, and only a future reconnect needs
   * the fresher one.
   */
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  /** Single place where the queue changes, so disk and screen never diverge. */
  const commitOutbox = useCallback(
    (next: OutboxEntryType[]) => {
      outboxRef.current = next;
      saveOutbox(next);
      setQueuedCount(pendingFor(next, conversationId).length);
    },
    [conversationId],
  );

  const writeMessage = useCallback(
    (incoming: ChatMessage) => {
      queryClient.setQueryData<ChatMessage[]>(
        chatKeys.messages(conversationId),
        (current) => settleMessage(current ?? [], incoming),
      );
    },
    [conversationId, queryClient],
  );

  /**
   * Hydrates the thread from the device before the network has said anything.
   *
   * This is what makes opening a chat with no signal show the conversation
   * instead of a spinner, and what brings back a message written before the
   * app was killed.
   */
  useEffect(() => {
    if (!conversationId) return;

    let cancelled = false;

    hydrated.current = (async () => {
      const [stored, cached] = await Promise.all([
        loadOutbox(),
        loadCachedMessages(conversationId),
      ]);

      // The screen moved on while the disk was being read.
      if (cancelled) return;

      outboxRef.current = stored;

      const waiting = pendingFor(stored, conversationId);
      setQueuedCount(waiting.length);

      queryClient.setQueryData<ChatMessage[]>(
        chatKeys.messages(conversationId),
        (current) =>
          waiting.reduce(
            (list, entry) => upsertMessage(list, toPendingMessage(entry)),
            // Never clobber a live list with a stale file.
            current ?? cached,
          ),
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [conversationId, queryClient]);

  /**
   * Sends everything queued for this conversation, oldest first.
   *
   * Sequential on purpose: the thread should arrive in the order it was
   * written, and a phone that just reconnected is the worst moment to open
   * twenty sockets' worth of work at once.
   */
  const flush = useCallback(async () => {
    const connection = connectionRef.current;
    if (!connection || flushing.current) return;

    flushing.current = true;

    // The queue has to be on hand before it can be sent; see `hydrated`.
    await hydrated.current;

    try {
      for (const entry of pendingFor(outboxRef.current, conversationId)) {
        if (!connection.isConnected()) break;

        const result = await connection.send(entry.body, entry.clientId);

        if (result.ok) {
          commitOutbox(dequeue(outboxRef.current, entry.clientId));
          writeMessage(result.message);
          continue;
        }

        if (result.retryable) {
          // Still no good. Count it and stop — the rest of the queue would
          // fail the same way, and the next reconnect will try again.
          commitOutbox(countAttempt(outboxRef.current, entry.clientId));
          break;
        }

        // The server refused it and will refuse it again. Drop it from the
        // queue but leave the bubble on screen marked failed: silently
        // deleting what somebody wrote is never the right answer.
        commitOutbox(dequeue(outboxRef.current, entry.clientId));
        queryClient.setQueryData<ChatMessage[]>(
          chatKeys.messages(conversationId),
          (current) =>
            (current ?? []).map((message) =>
              message.clientId === entry.clientId
                ? { ...message, status: "failed" as const }
                : message,
            ),
        );
      }
    } finally {
      flushing.current = false;
    }

    // Whatever the flush did, the server's own list is the truth now.
    void queryClient.invalidateQueries({
      queryKey: chatKeys.messages(conversationId),
    });
  }, [commitOutbox, conversationId, queryClient, writeMessage]);

  useEffect(() => {
    if (!conversationId) return;

    const connection = connectToConversation({
      conversationId,
      getToken: () => tokenRef.current,
      handlers: {
        onStatus: setStatus,

        // Fires on the first join and on every reconnect after it.
        onReady: () => void flush(),

        onMessage: (message) => {
          writeMessage(message);

          // The row preview and the unread dot both live on the list.
          void queryClient.invalidateQueries({
            queryKey: chatKeys.conversations(),
          });

          // The conversation is open and the message is on screen, so it has
          // been read.
          if (message.senderId === peerId) connection.markRead();
        },

        onTyping: ({ userId, isTyping }) => {
          if (userId !== peerId) return;

          setIsPeerTyping(isTyping);

          if (typingTimer.current) clearTimeout(typingTimer.current);

          // A "stopped typing" event can be lost, and an indicator stuck on
          // forever is worse than one that expires early.
          if (isTyping) {
            typingTimer.current = setTimeout(
              () => setIsPeerTyping(false),
              TYPING_TIMEOUT_MS,
            );
          }
        },

        onRead: ({ userId, at }) => {
          if (userId !== peerId) return;

          queryClient.setQueryData<ChatMessage[]>(
            chatKeys.messages(conversationId),
            (current) => markReadUpTo(current ?? [], { at, peerId }),
          );
        },
      },
    });

    connectionRef.current = connection;

    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      connection.close();
      connectionRef.current = null;
    };
  }, [conversationId, peerId, queryClient, flush, writeMessage]);

  /**
   * Keeps the device's copy honest, in both directions.
   *
   * Anything the server now lists that is still queued got through and the
   * ack was what was lost — the queue is where that is noticed, and dropping
   * it there is what stops a delivered message from re-sending on every
   * reconnect forever.
   */
  useEffect(() => {
    if (!conversationId || !messages) return;

    saveCachedMessages(conversationId, messages);

    const settled = reconcile(outboxRef.current, messages);
    if (settled.length !== outboxRef.current.length) commitOutbox(settled);

    /**
     * Put back anything still queued that the refetch washed away.
     *
     * A refetch replaces the whole list with the server's, and the server has
     * never heard of a message that has not been sent yet — so without this,
     * every successful refresh makes the queued messages vanish from the
     * screen while sitting safely in the outbox. Visibly losing a message is
     * indistinguishable from losing it.
     *
     * This settles after one pass: the second run finds nothing missing.
     */
    const missing = pendingFor(settled, conversationId).filter(
      (entry) => !messages.some((message) => message.id === entry.clientId),
    );

    if (missing.length > 0) {
      queryClient.setQueryData<ChatMessage[]>(
        chatKeys.messages(conversationId),
        (current) =>
          missing.reduce(
            (list, entry) => upsertMessage(list, toPendingMessage(entry)),
            current ?? [],
          ),
      );
    }
  }, [commitOutbox, conversationId, messages, queryClient]);

  const send = useCallback(
    async (body: string): Promise<SendResultType> => {
      const connection = connectionRef.current;
      const entry: OutboxEntryType = {
        clientId: newClientId(),
        conversationId,
        body,
        createdAt: new Date().toISOString(),
        attempts: 0,
      };

      // Queued and on screen *before* the socket is touched. If the app dies
      // between here and the ack, the message is still on the device.
      commitOutbox(enqueue(outboxRef.current, entry));
      writeMessage(toPendingMessage(entry));

      if (!connection || !connection.isConnected()) {
        return { ok: false, error: "Sin conexión.", retryable: true };
      }

      const result = await connection.send(body, entry.clientId);

      if (result.ok) {
        commitOutbox(dequeue(outboxRef.current, entry.clientId));
        writeMessage(result.message);
        void queryClient.invalidateQueries({
          queryKey: chatKeys.conversations(),
        });
      } else if (result.retryable) {
        commitOutbox(countAttempt(outboxRef.current, entry.clientId));
      } else {
        commitOutbox(dequeue(outboxRef.current, entry.clientId));
      }

      return result;
    },
    [commitOutbox, conversationId, queryClient, writeMessage],
  );

  const setTyping = useCallback((isTyping: boolean) => {
    connectionRef.current?.setTyping(isTyping);
  }, []);

  return { status, isPeerTyping, queuedCount, send, setTyping };
}

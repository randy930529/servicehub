import { io, type Socket } from "socket.io-client";

import { getApiBaseUrl } from "@/shared/lib/api-config";

import type { ChatConnectionStatus, ChatMessage } from "../domain/types";
import { toChatMessage, type ApiChatMessage } from "../domain/use-cases";

/**
 * Socket.IO, behind one function.
 *
 * Everything realtime and stateful lives here: the screens and the domain
 * never import `socket.io-client`, so they stay renderable in jest without a
 * server, and replacing the transport later means rewriting this file and
 * nothing else. Same arrangement as `features/payments/lib/stripe-checkout.ts`.
 */

/** How long a "typing" signal is believed without a refresh. */
export const TYPING_TIMEOUT_MS = 4000;

export type SendResultType =
  | { ok: true; message: ChatMessage }
  /**
   * `retryable` separates "the network did not cooperate" from "the server
   * refused this". The first stays queued; the second never will be accepted,
   * so retrying it forever would just be a message that never leaves.
   */
  | { ok: false; error: string; retryable: boolean };

export type ChatHandlersType = {
  onMessage(message: ChatMessage): void;
  /**
   * The room is joined and the socket is usable — on first connect and on
   * every reconnect after it. This is the moment to flush whatever was
   * written while there was no connection.
   */
  onReady(): void;
  onTyping(event: { userId: string; isTyping: boolean }): void;
  /** The other side read up to `at` (ISO 8601). */
  onRead(event: { userId: string; at: string }): void;
  onStatus(status: ChatConnectionStatus): void;
};

export type ChatConnectionType = {
  send(body: string, clientId: string): Promise<SendResultType>;
  /** Whether the socket is usable right now, for deciding to queue. */
  isConnected(): boolean;
  setTyping(isTyping: boolean): void;
  markRead(): void;
  close(): void;
};

export type ConnectToConversationInput = {
  conversationId: string;
  /**
   * Read at connect time, not passed as a value.
   *
   * Access tokens live ~15 minutes and rotate; a socket that reconnects an
   * hour later has to present the *current* one. Socket.IO calls this on
   * every reconnection attempt, so the handshake never carries a token that
   * expired while the phone was asleep.
   */
  getToken: () => string | null;
  handlers: ChatHandlersType;
};

/** Timeout on a send ack. Long enough for a slow network, short enough to retry. */
const ACK_TIMEOUT_MS = 10000;

/**
 * Opens a live connection to one conversation.
 *
 * Joins the room on every (re)connect: Socket.IO reconnects transparently but
 * rooms are per-connection server state, so a silent reconnect without a
 * re-join leaves a socket that looks online and receives nothing.
 */
export function connectToConversation({
  conversationId,
  getToken,
  handlers,
}: ConnectToConversationInput): ChatConnectionType {
  const socket: Socket = io(getApiBaseUrl(), {
    // React Native has no reliable XHR streaming, and the polling handshake
    // only adds a round trip we then abandon.
    transports: ["websocket"],
    auth: (cb) => cb({ token: getToken() }),
    /**
     * Never stop trying.
     *
     * This used to give up after five attempts, which is wrong for a phone:
     * the common case is not "the server is down", it is a lift, a tunnel or
     * a screen lock, and a socket that quit two minutes in leaves the chat
     * silently dead with no way back short of leaving the screen. The queue
     * below is what makes retrying forever safe — nothing is sent twice.
     */
    reconnectionAttempts: Infinity,
    // Exponential backoff between the two, with jitter so a server coming
    // back up does not get every phone at once.
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
    randomizationFactor: 0.5,
  });

  handlers.onStatus("connecting");

  socket.on("connect", () => {
    socket.emit(
      "conversation:join",
      { conversationId },
      (response: { ok?: boolean }) => {
        if (response?.ok) {
          handlers.onStatus("online");
          // Opening the conversation is reading it.
          socket.emit("message:read", { conversationId });
          handlers.onReady();
          return;
        }
        // Authenticated but not allowed in, or the thread is gone.
        handlers.onStatus("offline");
      },
    );
  });

  socket.on("disconnect", () => handlers.onStatus("offline"));
  socket.on("connect_error", () => handlers.onStatus("offline"));

  socket.on("message:new", (payload: { message: ApiChatMessage }) => {
    if (!payload?.message) return;
    handlers.onMessage(toChatMessage(payload.message));
  });

  socket.on(
    "typing",
    (payload: { userId: string; isTyping: boolean }) =>
      payload && handlers.onTyping(payload),
  );

  socket.on(
    "message:read",
    (payload: { userId: string; at: string }) =>
      payload && handlers.onRead(payload),
  );

  return {
    /**
     * Sends a message and resolves with what happened.
     *
     * Never rejects: an unhandled rejection inside an `onPress` is invisible,
     * and "did it send?" is the one question the UI has to be able to answer.
     * The ack is the server saying it **persisted** the message, not that it
     * received the packet.
     */
    isConnected: () => socket.connected,

    send(body, clientId) {
      return new Promise<SendResultType>((resolve) => {
        if (!socket.connected) {
          resolve({
            ok: false,
            error: "Sin conexión.",
            retryable: true,
          });
          return;
        }

        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          // Unknown, not failed: the server may well have stored it and lost
          // the ack. Retrying is safe because the client id makes the second
          // attempt the same message, and the refetch on reconnect is what
          // settles it either way.
          resolve({
            ok: false,
            error: "No pudimos confirmar el envío.",
            retryable: true,
          });
        }, ACK_TIMEOUT_MS);

        socket.emit(
          "message:send",
          { conversationId, body, clientId },
          (response: { ok?: boolean; message?: ApiChatMessage; error?: string }) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);

            if (response?.ok && response.message) {
              resolve({ ok: true, message: toChatMessage(response.message) });
              return;
            }

            // The server answered and said no: a thread that is gone, a body
            // it will not accept. Another identical attempt gets the same
            // answer.
            resolve({
              ok: false,
              error: response?.error ?? "No pudimos enviar el mensaje.",
              retryable: false,
            });
          },
        );
      });
    },

    setTyping(isTyping) {
      // Fire and forget: a typing signal that arrives late is worse than one
      // that never arrives.
      if (socket.connected) {
        socket.emit("typing", { conversationId, isTyping });
      }
    },

    markRead() {
      if (socket.connected) socket.emit("message:read", { conversationId });
    },

    close() {
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}

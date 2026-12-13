/**
 * Chat domain models.
 *
 * Plain TypeScript shared between screens, use-cases and the data layer. No
 * React and no Socket.IO here — the socket is platform I/O and lives in
 * `lib/chat-socket.ts`, so this layer stays testable without a server.
 */

export interface ChatPeer {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** The denormalized last message, which is all the list needs to render a row. */
export interface ConversationPreview {
  body: string;
  senderId: string;
  createdAt: string | null;
}

export interface Conversation {
  id: string;
  /** The other person. A conversation is always resolved for one viewer. */
  peer: ChatPeer;
  lastMessage: ConversationPreview | null;
  /**
   * Something new for me. A flag, not a count: the server derives it from the
   * last message and my read mark, and the row only shows a dot.
   */
  hasUnread: boolean;
  updatedAt: string | null;
}

/**
 * Where a message is in its life.
 *
 * `pending` and `failed` only ever exist on this device: the server has no
 * such states, because from its side a message either got stored or never
 * arrived. They are what lets the thread show what you wrote before the
 * network agrees that you wrote it.
 */
export type ChatMessageStatus = "sent" | "pending" | "failed";

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  /**
   * The id this message was born with, when it has one. Present on anything
   * this device sent since offline support; `null` on older messages and on
   * everything written by the other side.
   */
  clientId: string | null;
  status: ChatMessageStatus;
  createdAt: string | null;
  /**
   * Whether the other person has seen it. Only meaningful on my own messages —
   * it comes from their single read mark on the conversation, not from a flag
   * stored per message.
   */
  readByPeer: boolean;
}

/** What the socket is doing, which the header shows. */
export type ChatConnectionStatus = "connecting" | "online" | "offline";

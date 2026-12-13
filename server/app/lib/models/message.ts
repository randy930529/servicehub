import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose";

import { MESSAGE_MAX_LENGTH } from "@/app/lib/helpers/chat";

const messageSchema = new Schema(
  {
    conversation: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
    /**
     * Who wrote it. There is no recipient field: the conversation already
     * says who the two people are, and storing it twice is a second thing to
     * keep in sync.
     */
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: MESSAGE_MAX_LENGTH,
    },
    /**
     * The id the sender gave this message before it ever reached us.
     *
     * It is what makes a retry safe. The ack can be lost while the message is
     * already stored — a tunnel, a backgrounded app — and without this the
     * client's only options would be to drop the message or to send it twice.
     *
     * Optional: messages written before offline support have none, which is
     * also why the index below is partial.
     */
    clientId: { type: String, trim: true, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

/**
 * The history query: one conversation, newest first. Also what the read mark
 * is compared against, so the sort has to be indexed rather than in memory.
 */
messageSchema.index({ conversation: 1, createdAt: -1 });

/**
 * The idempotency guarantee itself: one message per client id per thread.
 *
 * **Unique**, so the database is the arbiter rather than a read-then-write —
 * a flushing outbox can fire the same message twice in the same millisecond
 * over two sockets, and both would pass a "have I stored this?" check.
 *
 * **Partial**, so the messages that predate offline support (and any the
 * server writes itself) are not all colliding on a missing field.
 */
messageSchema.index(
  { conversation: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $exists: true } } },
);

export type MessageDocument = InferSchemaType<typeof messageSchema>;

/**
 * Reuse the compiled model across hot-reloads (Next.js re-imports modules),
 * otherwise Mongoose throws "Cannot overwrite model once compiled".
 */
export const Message: Model<MessageDocument> =
  (models.Message as Model<MessageDocument>) ||
  model<MessageDocument>("Message", messageSchema);

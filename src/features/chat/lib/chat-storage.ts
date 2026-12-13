import { Directory, File, Paths } from "expo-file-system";

import type { ChatMessage } from "../domain/types";
import type { OutboxEntryType } from "./outbox";

/**
 * What the chat keeps on the device.
 *
 * Two things, for two different reasons: the **outbox**, so a message
 * survives the app being killed before the network came back, and a **copy of
 * each thread**, so opening a chat with no signal shows the conversation
 * instead of a spinner.
 *
 * In `Paths.document`, not `Paths.cache`: the system may delete the cache
 * directory whenever it wants storage back, and a queued message that the
 * phone decides to throw away is the exact failure this is here to prevent.
 *
 * **Nothing here throws.** A corrupted or unreadable file reads as "nothing
 * stored"; losing the local copy is a bad day, while an exception on mount
 * would be a chat that cannot be opened at all.
 */

const FOLDER = "chat";
const OUTBOX_FILE = "outbox.json";

/** How many messages per thread are kept offline. One screenful and some. */
export const CACHED_MESSAGE_LIMIT = 50;

function chatDirectory(): Directory {
  const directory = new Directory(Paths.document, FOLDER);
  // `idempotent` so a second call is not an error; the directory outlives
  // every write.
  directory.create({ idempotent: true, intermediates: true });
  return directory;
}

/**
 * Reads are **async** and writes are sync, which is not an inconsistency.
 *
 * Reading happens on mount, where blocking is blocking the first paint; the
 * async form keeps it off that path. Writing happens inside event handlers
 * where a few milliseconds cost nothing and where finishing synchronously is
 * worth something: the queue is on disk before the function that queued it
 * returns.
 */
async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    const file = new File(chatDirectory(), name);
    if (!file.exists) return fallback;

    const parsed: unknown = JSON.parse(await file.text());
    return Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    // Unreadable or not the shape we wrote. Start over rather than crash.
    return fallback;
  }
}

function writeJson(name: string, value: unknown): void {
  try {
    const file = new File(chatDirectory(), name);
    if (!file.exists) file.create();
    file.write(JSON.stringify(value));
  } catch {
    // Out of space, or no permission. The in-memory copy is still correct
    // for this session, which is the more important half.
  }
}

/** One file per conversation, so a long thread never rewrites the others. */
function messagesFileName(conversationId: string): string {
  // Ids come from Mongo, but a path is a path: anything that is not plainly
  // safe gets stripped rather than trusted.
  return `messages-${conversationId.replace(/[^a-zA-Z0-9]/g, "")}.json`;
}

export function loadOutbox(): Promise<OutboxEntryType[]> {
  return readJson<OutboxEntryType[]>(OUTBOX_FILE, []);
}

export function saveOutbox(outbox: OutboxEntryType[]): void {
  writeJson(OUTBOX_FILE, outbox);
}

export function loadCachedMessages(
  conversationId: string,
): Promise<ChatMessage[]> {
  return readJson<ChatMessage[]>(messagesFileName(conversationId), []);
}

export function saveCachedMessages(
  conversationId: string,
  messages: ChatMessage[],
): void {
  // Only what the server has confirmed: the pending ones live in the outbox,
  // and storing them twice would resurrect them as delivered after a restart.
  const confirmed = messages
    .filter((message) => message.status === "sent")
    .slice(0, CACHED_MESSAGE_LIMIT);

  writeJson(messagesFileName(conversationId), confirmed);
}

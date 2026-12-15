import { beforeEach, describe, expect, jest, test } from "@jest/globals";

jest.mock("expo-file-system", () =>
  require("../../../helpers/fake-file-system").fakeFileSystem,
);

import type { ChatMessage } from "@/features/chat/domain/types";
import {
  CACHED_MESSAGE_LIMIT,
  loadCachedMessages,
  loadOutbox,
  saveCachedMessages,
  saveOutbox,
} from "@/features/chat/lib/chat-storage";
import type { OutboxEntryType } from "@/features/chat/lib/outbox";
import {
  fileSystemState,
  resetFileSystem,
} from "../../../helpers/fake-file-system";

/**
 * What the chat keeps on the device.
 *
 * This is the layer that makes "a message is never lost" true across the app
 * being killed, so the cases worth writing are the ones where the device
 * misbehaves: a file that was half-written, bytes that are not ours, a disk
 * that is full. None of them may throw, and none may invent a message.
 */

const CONVERSATION = "6ade7f72e292000a0fce6daa";

function entry(over: Partial<OutboxEntryType> = {}): OutboxEntryType {
  return {
    clientId: "c-1",
    conversationId: CONVERSATION,
    body: "hola",
    createdAt: "2026-12-15T10:00:00.000Z",
    attempts: 0,
    ...over,
  };
}

function message(over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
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

beforeEach(() => {
  resetFileSystem();
});

describe("the outbox", () => {
  test("is empty before anything was ever queued", async () => {
    await expect(loadOutbox()).resolves.toEqual([]);
  });

  test("survives being written and read back", async () => {
    saveOutbox([entry()]);

    const restored = await loadOutbox();
    expect(restored).toHaveLength(1);
    expect(restored[0].clientId).toBe("c-1");
  });

  test("reads as empty when the file is not ours", async () => {
    // A half-written file after a crash looks like this, and treating it as
    // a queue would be worse than starting over.
    fileSystemState.files["doc/chat/outbox.json"] = "{ roto";

    await expect(loadOutbox()).resolves.toEqual([]);
  });

  test("reads as empty when the file holds the wrong shape", async () => {
    fileSystemState.files["doc/chat/outbox.json"] = '{"not":"an array"}';

    await expect(loadOutbox()).resolves.toEqual([]);
  });

  test("a full disk does not take the chat down with it", async () => {
    fileSystemState.failWrites = true;

    expect(() => saveOutbox([entry()])).not.toThrow();
  });

  test("an unreadable device reads as empty", async () => {
    saveOutbox([entry()]);
    fileSystemState.failReads = true;

    await expect(loadOutbox()).resolves.toEqual([]);
  });
});

describe("the cached thread", () => {
  test("is empty for a conversation never opened", async () => {
    await expect(loadCachedMessages(CONVERSATION)).resolves.toEqual([]);
  });

  test("keeps only what the server confirmed", async () => {
    // The pending ones live in the outbox; storing them here too would
    // resurrect them as delivered after a restart.
    saveCachedMessages(CONVERSATION, [
      message({ id: "m1", status: "sent" }),
      message({ id: "c-2", status: "pending", clientId: "c-2" }),
      message({ id: "c-3", status: "failed", clientId: "c-3" }),
    ]);

    const restored = await loadCachedMessages(CONVERSATION);
    expect(restored).toHaveLength(1);
    expect(restored[0].id).toBe("m1");
  });

  test("stops at the limit instead of growing without end", async () => {
    const many = Array.from({ length: CACHED_MESSAGE_LIMIT + 20 }, (_, i) =>
      message({ id: `m${i}` }),
    );

    saveCachedMessages(CONVERSATION, many);

    await expect(loadCachedMessages(CONVERSATION)).resolves.toHaveLength(
      CACHED_MESSAGE_LIMIT,
    );
  });

  test("keeps each conversation in its own file", async () => {
    // One long thread must not rewrite — or leak into — the others.
    saveCachedMessages(CONVERSATION, [message({ id: "mine" })]);
    saveCachedMessages("otra", [message({ id: "ajeno" })]);

    const restored = await loadCachedMessages(CONVERSATION);
    expect(restored.map((m) => m.id)).toEqual(["mine"]);
  });

  test("does not let an id out of a conversation become a path", async () => {
    // Ids come from Mongo, but a path is a path.
    saveCachedMessages("../../escape", [message()]);

    expect(
      Object.keys(fileSystemState.files).every((path) => !path.includes("..")),
    ).toBe(true);
  });
});

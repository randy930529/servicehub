import { beforeEach, describe, expect, jest, test } from "@jest/globals";

jest.mock("expo-file-system", () =>
  require("../../helpers/fake-file-system").fakeFileSystem,
);

import {
  readPreference,
  writePreference,
} from "@/shared/lib/device-preferences";
import {
  fileSystemState,
  resetFileSystem,
} from "../../helpers/fake-file-system";

/**
 * The small choices that have to survive a restart.
 *
 * Every case here is a failure the real device can produce and the happy
 * path cannot show: no file yet, a file that is not JSON, a disk that will
 * not take a write. The rule this is pinning down is that **none of them
 * throws** — a preference that cannot be read is a shrug, while an exception
 * on startup is a white screen.
 */

beforeEach(() => {
  resetFileSystem();
});

describe("reading", () => {
  test("a preference nobody has set is simply absent", async () => {
    expect(await readPreference("themePreference")).toBeNull();
  });

  test("reads back what was written", async () => {
    await writePreference("themePreference", "dark");
    expect(await readPreference("themePreference")).toBe("dark");
  });

  test("an unreadable file reads as nothing, not as an error", async () => {
    await writePreference("themePreference", "dark");
    fileSystemState.failReads = true;

    await expect(readPreference("themePreference")).resolves.toBeNull();
  });

  test("bytes that are not JSON read as nothing", async () => {
    // A half-written file after a crash looks exactly like this.
    fileSystemState.files["doc/preferences/ui.json"] = "{ no es json";

    await expect(readPreference("themePreference")).resolves.toBeNull();
  });

  test("JSON of the wrong shape reads as nothing", async () => {
    fileSystemState.files["doc/preferences/ui.json"] = '["dark"]';

    await expect(readPreference("themePreference")).resolves.toBeNull();
  });
});

describe("writing", () => {
  test("leaves the other preferences alone", async () => {
    // Read-modify-write: one file holds them all, so a careless write would
    // quietly drop every setting but the one being changed.
    await writePreference("themePreference", "dark");
    await writePreference("lastTab", "chat");

    expect(await readPreference("themePreference")).toBe("dark");
    expect(await readPreference("lastTab")).toBe("chat");
  });

  test("overwrites a preference rather than appending", async () => {
    await writePreference("themePreference", "dark");
    await writePreference("themePreference", "light");

    expect(await readPreference("themePreference")).toBe("light");
  });

  test("a disk that refuses the write does not throw", async () => {
    // The choice still holds for this session, which is the half the person
    // is looking at.
    fileSystemState.failWrites = true;

    await expect(
      writePreference("themePreference", "dark"),
    ).resolves.toBeUndefined();
  });
});

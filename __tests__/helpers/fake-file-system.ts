/**
 * `expo-file-system` as an in-memory filesystem.
 *
 * The real one is a native module: in jest it is a stub that neither stores
 * nor fails, so a test against it proves nothing in either direction. This
 * double is small enough to be obviously right and lets the interesting
 * cases — a file that is not there, bytes that are not JSON, a disk that
 * refuses — actually be staged.
 *
 * Wire it up with:
 *
 *     jest.mock("expo-file-system", () =>
 *       require("../helpers/fake-file-system").fakeFileSystem,
 *     );
 */

type FakeStateType = {
  /** Path → contents. */
  files: Record<string, string>;
  /** Set to make every write throw, as a full disk would. */
  failWrites: boolean;
  /** Set to make every read throw, as a permission problem would. */
  failReads: boolean;
};

export const fileSystemState: FakeStateType = {
  files: {},
  failWrites: false,
  failReads: false,
};

export function resetFileSystem() {
  fileSystemState.files = {};
  fileSystemState.failWrites = false;
  fileSystemState.failReads = false;
}

function join(parts: unknown[]): string {
  return parts
    .map((part) =>
      typeof part === "string" ? part : ((part as { uri?: string }).uri ?? ""),
    )
    .filter(Boolean)
    .join("/");
}

class FakeDirectory {
  uri: string;

  constructor(...parts: unknown[]) {
    this.uri = join(parts);
  }

  // Directories are implicit here: a file's path is its whole identity.
  create() {}
}

class FakeFile {
  uri: string;

  constructor(...parts: unknown[]) {
    this.uri = join(parts);
  }

  get exists(): boolean {
    return this.uri in fileSystemState.files;
  }

  create() {
    if (fileSystemState.failWrites) throw new Error("disk full");
    fileSystemState.files[this.uri] ??= "";
  }

  write(contents: string) {
    if (fileSystemState.failWrites) throw new Error("disk full");
    fileSystemState.files[this.uri] = contents;
  }

  async text(): Promise<string> {
    if (fileSystemState.failReads) throw new Error("permission denied");
    const contents = fileSystemState.files[this.uri];
    if (contents === undefined) throw new Error("no such file");
    return contents;
  }

  textSync(): string {
    if (fileSystemState.failReads) throw new Error("permission denied");
    const contents = fileSystemState.files[this.uri];
    if (contents === undefined) throw new Error("no such file");
    return contents;
  }

  delete() {
    delete fileSystemState.files[this.uri];
  }
}

export const fakeFileSystem = {
  File: FakeFile,
  Directory: FakeDirectory,
  Paths: {
    document: { uri: "doc" },
    cache: { uri: "cache" },
  },
};

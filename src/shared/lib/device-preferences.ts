import { Directory, File, Paths } from "expo-file-system";

/**
 * Small, non-secret choices that should survive a restart.
 *
 * Deliberately **not** `expo-secure-store`: that is the keystore, it is for
 * the session tokens, and putting a theme preference through encrypted
 * storage would blur a line that is worth keeping sharp. A plain file in the
 * documents directory is the right weight for "this person prefers dark".
 *
 * Nothing here throws. A preference that cannot be read is a preference at
 * its default, which is a shrug; an exception on startup is a white screen.
 */

const FOLDER = "preferences";
const FILE = "ui.json";

type PreferencesType = Record<string, string>;

function preferencesDirectory(): Directory {
  const directory = new Directory(Paths.document, FOLDER);
  directory.create({ idempotent: true, intermediates: true });
  return directory;
}

async function readAll(): Promise<PreferencesType> {
  try {
    const file = new File(preferencesDirectory(), FILE);
    if (!file.exists) return {};

    const parsed: unknown = JSON.parse(await file.text());
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as PreferencesType)
      : {};
  } catch {
    return {};
  }
}

/** Reading is async so it stays off the first render; see `chat-storage.ts`. */
export async function readPreference(key: string): Promise<string | null> {
  return (await readAll())[key] ?? null;
}

/**
 * Writes one preference, leaving the others alone.
 *
 * Read-modify-write rather than a file per key: these are a handful of short
 * strings written when somebody taps a setting, and one file is one thing to
 * reason about.
 */
export async function writePreference(
  key: string,
  value: string,
): Promise<void> {
  try {
    const current = await readAll();
    const file = new File(preferencesDirectory(), FILE);
    if (!file.exists) file.create();
    file.write(JSON.stringify({ ...current, [key]: value }));
  } catch {
    // Out of space or no permission. The choice still holds for this session,
    // which is the half the person is actually looking at.
  }
}

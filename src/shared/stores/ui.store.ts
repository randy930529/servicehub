import { create } from "zustand";

import {
  readPreference,
  writePreference,
} from "@/shared/lib/device-preferences";

const THEME_KEY = "themePreference";

/** User's theme choice; `system` follows the OS setting. */
export type ThemePreference = "system" | "light" | "dark";

type UIState = {
  // --- Theme ---
  themePreference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
  /**
   * Restores the stored choice on startup. Called once from the root layout,
   * next to the session hydration — a theme that resets to "system" on every
   * launch is a switch that does not really work.
   */
  hydrateTheme: () => Promise<void>;

  // --- Modals ---
  /** Id of the currently open modal, or null when none is open. */
  activeModal: string | null;
  openModal: (id: string) => void;
  closeModal: () => void;

  // --- Session cache ---
  /**
   * Ephemeral, in-memory key/value store for the current app session (e.g. the
   * last selected filters). Not persisted — cleared on reload. For durable data
   * use React Query (server state) or SecureStore (auth token).
   */
  sessionCache: Record<string, unknown>;
  setSessionValue: (key: string, value: unknown) => void;
  getSessionValue: <T>(key: string) => T | undefined;
  clearSession: () => void;
};

export const useUIStore = create<UIState>((set, get) => ({
  themePreference: "system",
  setThemePreference: (themePreference) => {
    set({ themePreference });
    // Fire and forget: the screen has already repainted, and a preference
    // that fails to reach disk is worth less than a blocked tap.
    void writePreference(THEME_KEY, themePreference);
  },

  hydrateTheme: async () => {
    const stored = await readPreference(THEME_KEY);
    if (stored === "system" || stored === "light" || stored === "dark") {
      set({ themePreference: stored });
    }
  },

  activeModal: null,
  openModal: (activeModal) => set({ activeModal }),
  closeModal: () => set({ activeModal: null }),

  sessionCache: {},
  setSessionValue: (key, value) =>
    set((state) => ({
      sessionCache: { ...state.sessionCache, [key]: value },
    })),
  getSessionValue: <T,>(key: string) => get().sessionCache[key] as T | undefined,
  clearSession: () => set({ sessionCache: {} }),
}));

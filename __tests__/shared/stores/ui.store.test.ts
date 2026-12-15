import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("expo-file-system", () =>
  require("../../helpers/fake-file-system").fakeFileSystem,
);

import { readPreference } from "@/shared/lib/device-preferences";
import { useUIStore } from "@/shared/stores/ui.store";
import {
  fileSystemState,
  resetFileSystem,
} from "../../helpers/fake-file-system";

describe("useUIStore", () => {
  beforeEach(() => {
    useUIStore.setState({
      themePreference: "system",
      activeModal: null,
      sessionCache: {},
    });
    resetFileSystem();
  });

  describe("theme", () => {
    it("defaults to system and can be changed", () => {
      expect(useUIStore.getState().themePreference).toBe("system");
      useUIStore.getState().setThemePreference("dark");
      expect(useUIStore.getState().themePreference).toBe("dark");
    });

    it("writes the choice to the device", async () => {
      // A switch that forgets on restart is a switch that does not work.
      useUIStore.getState().setThemePreference("dark");

      // The write is fire-and-forget on purpose: the screen has already
      // repainted, so the assertion waits for the disk rather than the tap.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(await readPreference("themePreference")).toBe("dark");
    });

    it("restores a stored choice on startup", async () => {
      fileSystemState.files["doc/preferences/ui.json"] =
        JSON.stringify({ themePreference: "light" });

      await useUIStore.getState().hydrateTheme();

      expect(useUIStore.getState().themePreference).toBe("light");
    });

    it("stays on the default when nothing was stored", async () => {
      await useUIStore.getState().hydrateTheme();

      expect(useUIStore.getState().themePreference).toBe("system");
    });

    it("ignores a stored value that is not a theme", async () => {
      // The file is on the device and anything could have written to it;
      // a junk value must not leave the app in a theme that does not exist.
      fileSystemState.files["doc/preferences/ui.json"] =
        JSON.stringify({ themePreference: "neón" });

      await useUIStore.getState().hydrateTheme();

      expect(useUIStore.getState().themePreference).toBe("system");
    });

    it("survives a device that cannot be read", async () => {
      fileSystemState.failReads = true;

      await expect(
        useUIStore.getState().hydrateTheme(),
      ).resolves.toBeUndefined();
      expect(useUIStore.getState().themePreference).toBe("system");
    });
  });

  describe("modals", () => {
    it("opens and closes a modal", () => {
      expect(useUIStore.getState().activeModal).toBeNull();

      useUIStore.getState().openModal("filters");
      expect(useUIStore.getState().activeModal).toBe("filters");

      useUIStore.getState().closeModal();
      expect(useUIStore.getState().activeModal).toBeNull();
    });
  });

  describe("session cache", () => {
    it("stores and reads typed values", () => {
      useUIStore.getState().setSessionValue("selectedCategory", "hogar");
      expect(useUIStore.getState().getSessionValue<string>("selectedCategory")).toBe(
        "hogar",
      );
    });

    it("returns undefined for missing keys", () => {
      expect(useUIStore.getState().getSessionValue("nope")).toBeUndefined();
    });

    it("clears all cached values", () => {
      useUIStore.getState().setSessionValue("a", 1);
      useUIStore.getState().clearSession();
      expect(useUIStore.getState().sessionCache).toEqual({});
    });
  });
});

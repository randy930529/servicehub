import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";

import { ThemeSwitch } from "@/shared/components/ui/theme-switch";
import { Colors } from "@/shared/constants/theme";
import { useUIStore } from "@/shared/stores/ui.store";

// Writing the preference is real file I/O on a device; the store's contract
// is what this file is about.
jest.mock("@/shared/lib/device-preferences", () => ({
  readPreference: jest.fn(async () => null),
  writePreference: jest.fn(async () => undefined),
}));

// The OS says light; the point of the switch is to be able to disagree.
jest.mock("@/shared/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));

beforeEach(() => {
  useUIStore.setState({ themePreference: "system" });
});

describe("ThemeSwitch", () => {
  test("starts on whatever the store says", async () => {
    const { getByTestId } = await render(<ThemeSwitch />);

    expect(getByTestId("theme-switch-system").props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
  });

  test("changing it changes the preference", async () => {
    const { getByTestId } = await render(<ThemeSwitch />);

    await fireEvent.press(getByTestId("theme-switch-dark"));

    expect(useUIStore.getState().themePreference).toBe("dark");
  });

  test("the chosen option is the one announced as selected", async () => {
    // Colour alone cannot carry this: a screen reader has no way to see
    // which pill is filled.
    const { getByTestId } = await render(<ThemeSwitch />);

    await fireEvent.press(getByTestId("theme-switch-light"));

    expect(getByTestId("theme-switch-light").props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
    expect(getByTestId("theme-switch-dark").props.accessibilityState).toEqual(
      expect.objectContaining({ selected: false }),
    );
  });

  test("the group tells a screen reader what it is for", async () => {
    const { getByTestId } = await render(<ThemeSwitch />);

    expect(getByTestId("theme-switch").props.accessibilityRole).toBe(
      "radiogroup",
    );
    expect(getByTestId("theme-switch").props.accessibilityLabel).toBeTruthy();
  });

  test("repaints when the preference flips", async () => {
    // The acceptance criterion, as a test: picking dark has to actually
    // reach the rendered colours, not just the store.
    const { getByTestId } = await render(<ThemeSwitch />);

    await fireEvent.press(getByTestId("theme-switch-dark"));

    const pill = getByTestId("theme-switch-dark");
    const styles = Array.isArray(pill.props.style)
      ? Object.assign({}, ...pill.props.style.filter(Boolean))
      : pill.props.style;

    expect(styles.backgroundColor).toBe(Colors.dark.brand);
  });
});

import { Pressable, StyleSheet, View } from "react-native";

import { ThemedText } from "@/shared/components/themed-text";
import { Radius, Spacing } from "@/shared/constants/theme";
import { useTheme } from "@/shared/hooks/use-theme";
import {
  useUIStore,
  type ThemePreference,
} from "@/shared/stores/ui.store";

/**
 * Light / dark / follow the system.
 *
 * A segmented control rather than a toggle, because there are three answers
 * and "follow the system" is the one most people want — a two-state switch
 * would force everyone to pin a theme they did not ask to pin.
 */

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

export function ThemeSwitch() {
  const theme = useTheme();
  const preference = useUIStore((state) => state.themePreference);
  const setPreference = useUIStore((state) => state.setThemePreference);

  return (
    <View
      style={[styles.row, { backgroundColor: theme.backgroundElement }]}
      // Announced as one control with three choices, instead of three loose
      // buttons whose relationship a screen reader has no way to guess.
      accessibilityRole="radiogroup"
      accessibilityLabel="Tema de la aplicación"
      testID="theme-switch"
    >
      {OPTIONS.map((option) => {
        const active = preference === option.value;

        return (
          <Pressable
            key={option.value}
            onPress={() => setPreference(option.value)}
            style={[
              styles.option,
              active && { backgroundColor: theme.brand },
            ]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
            testID={`theme-switch-${option.value}`}
          >
            <ThemedText
              type="smallBold"
              // `onBrand` on the selected pill, normal text elsewhere: the
              // pill is a fill, and a fill has its own foreground.
              style={{ color: active ? theme.onBrand : theme.text }}
            >
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    borderRadius: Radius.md,
    flexDirection: "row",
    gap: Spacing.one,
    padding: Spacing.one,
  },
  option: {
    alignItems: "center",
    borderRadius: Radius.sm,
    flex: 1,
    paddingVertical: Spacing.two,
  },
});

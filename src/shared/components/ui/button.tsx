import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from "react-native";

import { ThemedText } from "@/shared/components/themed-text";
import { Radius, Spacing } from "@/shared/constants/theme";
import { useTheme } from "@/shared/hooks/use-theme";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = PressableProps & {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
};

export function Button({
  label,
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  return (
    <Pressable
      disabled={isDisabled}
      accessibilityRole="button"
      // The label is the accessible name unless the caller overrides it; a
      // button whose name a screen reader has to guess from its children is
      // a button nobody can find.
      accessibilityLabel={rest.accessibilityLabel ?? label}
      // `busy` is why this is not just `disabled`: a loading button is not
      // broken, it is working, and those sound different.
      accessibilityState={{ disabled: Boolean(isDisabled), busy: loading }}
      style={({ pressed }) => [
        styles.base,
        sizeStyles[size],
        variantStyle(variant, theme, pressed),
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        style as object,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={
            variant === "primary"
              ? theme.onBrand
              : variant === "destructive"
                ? theme.onDanger
                : theme.brandText
          }
        />
      ) : (
        <ThemedText
          style={[styles.label, sizeLabelStyles[size], labelColor(variant, theme)]}
        >
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

function variantStyle(
  variant: ButtonVariant,
  theme: ReturnType<typeof useTheme>,
  pressed: boolean
) {
  switch (variant) {
    case "primary":
      return { backgroundColor: pressed ? theme.brandPressed : theme.brand };
    case "secondary":
      return {
        backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
      };
    case "outline":
      return {
        backgroundColor: pressed ? theme.backgroundElement : "transparent",
        borderWidth: 1.5,
        borderColor: theme.border,
      };
    case "ghost":
      return {
        backgroundColor: pressed ? theme.backgroundElement : "transparent",
      };
    case "destructive":
      return {
        backgroundColor: pressed ? theme.dangerPressed : theme.danger,
      };
  }
}

function labelColor(variant: ButtonVariant, theme: ReturnType<typeof useTheme>) {
  if (variant === "primary") return { color: theme.onBrand };
  if (variant === "destructive") return { color: theme.onDanger };
  // `brandText`, not `brand`: on the page these are words, and the readable
  // shade of the brand is not the same as the one you fill a button with.
  if (variant === "ghost" || variant === "outline") {
    return { color: theme.brandText };
  }
  return { color: theme.text };
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radius.md,
  },
  fullWidth: {
    alignSelf: "stretch",
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    fontWeight: "600",
  },
});

const sizeStyles = StyleSheet.create({
  sm: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Radius.sm,
  },
  md: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2 },
  lg: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three - 2 },
});

const sizeLabelStyles = StyleSheet.create({
  sm: { fontSize: 13 },
  md: { fontSize: 15 },
  lg: { fontSize: 17 },
});

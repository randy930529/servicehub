import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  TextInput as RNTextInput,
  type TextInputProps as RNTextInputProps,
  View,
} from "react-native";
import { SymbolView } from "expo-symbols";

import { ThemedText } from "@/shared/components/themed-text";
import { Radius, Spacing, Typography } from "@/shared/constants/theme";
import { useTheme } from "@/shared/hooks/use-theme";

export type TextInputProps = RNTextInputProps & {
  label?: string;
  error?: string;
  helper?: string;
};

export function TextInput({ label, error, helper, style, secureTextEntry, ...rest }: TextInputProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secureTextEntry ?? false);

  // Three states, three tokens. The first two carry meaning — this field is
  // wrong, this field has focus — so they are the ones the contrast test
  // holds to 3:1 against the page.
  const borderColor = error
    ? theme.danger
    : focused
      ? theme.brand
      : theme.border;

  return (
    <View style={styles.wrapper}>
      {label && (
        <ThemedText type="smallBold" style={styles.label}>
          {label}
        </ThemedText>
      )}

      <View
        style={[
          styles.inputRow,
          { backgroundColor: theme.backgroundElement, borderColor },
          focused && styles.focused,
        ]}
      >
        <RNTextInput
          style={[styles.input, { color: theme.text }, style as object]}
          placeholderTextColor={theme.textSecondary}
          secureTextEntry={hidden}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // The visible label is the field's name for a screen reader too:
          // without this the only thing announced is whatever was typed.
          accessibilityLabel={rest.accessibilityLabel ?? label}
          // The error wins over the helper, because a field that is wrong has
          // exactly one thing worth saying.
          accessibilityHint={rest.accessibilityHint ?? error ?? helper}
          {...rest}
        />
        {secureTextEntry && (
          <Pressable
            onPress={() => setHidden((v) => !v)}
            style={styles.eyeBtn}
            accessibilityRole="button"
            // An unlabelled icon button is announced as "button" and nothing
            // else, which is the most common accessibility bug in any app.
            accessibilityLabel={hidden ? "Mostrar contraseña" : "Ocultar contraseña"}
            accessibilityState={{ expanded: !hidden }}
          >
            <SymbolView
              name={hidden ? "eye" : "eye.slash"}
              size={18}
              tintColor={theme.textSecondary}
            />
          </Pressable>
        )}
      </View>

      {(error || helper) && (
        <ThemedText
          type="small"
          style={[
            styles.hint,
            { color: error ? theme.dangerText : theme.textSecondary },
          ]}
          // Announced as an alert so the error reaches someone who is not
          // looking at the field when it appears.
          accessibilityLiveRegion={error ? "polite" : "none"}
        >
          {error ?? helper}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: Spacing.one,
  },
  label: {
    marginBottom: 2,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
  },
  focused: {
    borderWidth: 2,
  },
  input: {
    flex: 1,
    fontSize: Typography.body.fontSize,
    paddingVertical: Spacing.two + 2,
  },
  eyeBtn: {
    paddingLeft: Spacing.two,
    paddingVertical: Spacing.two,
  },
  hint: {
    marginTop: 2,
  },
});

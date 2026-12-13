import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { Spinner } from "@/shared/components/ui/spinner";
import { TextInput } from "@/shared/components/ui/text-input";
import { ThemeSwitch } from "@/shared/components/ui/theme-switch";
import { ThemedText } from "@/shared/components/themed-text";
import { ThemedView } from "@/shared/components/themed-view";
import {
  BottomTabInset,
  Radius,
  Spacing,
  Typography,
  type ThemeColor,
} from "@/shared/constants/theme";
import { useResolvedColorScheme } from "@/shared/hooks/use-resolved-color-scheme";
import { useTheme } from "@/shared/hooks/use-theme";
import { AA_TEXT, contrastRatio, formatRatio } from "@/shared/lib/contrast";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <ThemedText type="smallBold" style={[styles.sectionTitle, { color: theme.textSecondary }]}>
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

/**
 * A colour, its token name, and what it actually measures against the surface
 * it is meant to be read on.
 *
 * Printing the ratio here is the point: a gallery that only shows swatches
 * invites picking by eye, which is how the palette drifted below AA in the
 * first place.
 */
function Swatch({
  token,
  against,
  role,
}: {
  token: ThemeColor;
  /** The surface this colour is read on, when it is a text colour. */
  against?: ThemeColor;
  role: "text" | "fill";
}) {
  const theme = useTheme();
  const value = theme[token];
  const surface = against ? theme[against] : undefined;
  const ratio = surface ? contrastRatio(value, surface) : null;

  return (
    <View style={styles.swatchRow}>
      <View
        style={[
          styles.swatch,
          {
            backgroundColor: role === "fill" ? value : theme.backgroundElement,
            borderColor: theme.border,
          },
        ]}
      >
        {role === "text" ? (
          <ThemedText type="smallBold" style={{ color: value }}>
            Aa
          </ThemedText>
        ) : null}
      </View>

      <View style={styles.swatchText}>
        <ThemedText type="smallBold">{token}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {value}
          {ratio !== null
            ? `  ·  ${formatRatio(value, surface as string)} ${ratio >= AA_TEXT ? "AA" : "decorativo"}`
            : ""}
        </ThemedText>
      </View>
    </View>
  );
}

export default function PlaygroundScreen() {
  const insets = useSafeAreaInsets();
  const [inputValue, setInputValue] = useState("");
  const [passwordValue, setPasswordValue] = useState("");
  const theme = useTheme();
  const scheme = useResolvedColorScheme();

  return (
    <ThemedView style={styles.flex}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + Spacing.four, paddingBottom: insets.bottom + BottomTabInset + Spacing.four },
        ]}
      >
        <ThemedText type="subtitle" style={styles.pageTitle}>
          Design system
        </ThemedText>

        <Section title={`TEMA — ACTIVO: ${scheme.toUpperCase()}`}>
          <ThemeSwitch />
          <ThemedText type="small" themeColor="textSecondary">
            Todo lo de abajo se repinta al cambiarlo. Si algo no lo hace, es que
            tiene un color escrito a mano.
          </ThemedText>
        </Section>

        <Section title="COLOR — TEXTO SOBRE LA PÁGINA">
          <Swatch token="text" against="background" role="text" />
          <Swatch token="textSecondary" against="background" role="text" />
          <Swatch token="brandText" against="background" role="text" />
          <Swatch token="dangerText" against="background" role="text" />
          <Swatch token="warningText" against="background" role="text" />
          <Swatch token="successText" against="background" role="text" />
        </Section>

        <Section title="COLOR — RELLENOS Y SU TEXTO">
          <Swatch token="brand" role="fill" />
          <Swatch token="brandPressed" role="fill" />
          <Swatch token="danger" role="fill" />
          <Swatch token="dangerPressed" role="fill" />
          <Swatch token="brandAccent" role="fill" />
          <ThemedText type="small" themeColor="textSecondary">
            `brandAccent` es el azul de identidad y el único que no llega a AA
            para texto: solo decoración, nunca con palabras encima.
          </ThemedText>
        </Section>

        <Section title="TIPOGRAFÍA">
          {(Object.keys(Typography) as (keyof typeof Typography)[]).map((name) => (
            <ThemedText key={name} style={Typography[name]}>
              {name} · {Typography[name].fontSize}/{Typography[name].lineHeight}
            </ThemedText>
          ))}
        </Section>

        <Section title="ESPACIADO">
          {(Object.keys(Spacing) as (keyof typeof Spacing)[]).map((name) => (
            <View key={name} style={styles.scaleRow}>
              <View
                style={{
                  backgroundColor: theme.brandAccent,
                  height: Spacing.two,
                  width: Spacing[name],
                }}
              />
              <ThemedText type="small" themeColor="textSecondary">
                {name} · {Spacing[name]}
              </ThemedText>
            </View>
          ))}
        </Section>

        <Section title="RADIOS">
          <View style={styles.row}>
            {(Object.keys(Radius) as (keyof typeof Radius)[]).map((name) => (
              <View key={name} style={styles.scaleRow}>
                <View
                  style={{
                    backgroundColor: theme.backgroundSelected,
                    borderRadius: Radius[name],
                    height: 40,
                    width: 40,
                  }}
                />
                <ThemedText type="small" themeColor="textSecondary">
                  {name}
                </ThemedText>
              </View>
            ))}
          </View>
        </Section>

        <Section title="SPINNER">
          <Spinner />
        </Section>

        {/* BUTTON — VARIANTES */}
        <Section title="BUTTON — VARIANTES">
          <Button label="Primary" variant="primary" />
          <Button label="Secondary" variant="secondary" />
          <Button label="Outline" variant="outline" />
          <Button label="Ghost" variant="ghost" />
          <Button label="Destructive" variant="destructive" />
        </Section>

        {/* BUTTON — TAMAÑOS */}
        <Section title="BUTTON — TAMAÑOS">
          <Button label="Small" variant="primary" size="sm" />
          <Button label="Medium" variant="primary" size="md" />
          <Button label="Large" variant="primary" size="lg" />
        </Section>

        {/* BUTTON — ESTADOS */}
        <Section title="BUTTON — ESTADOS">
          <Button label="Full width" variant="primary" size="md" fullWidth />
          <Button label="Loading..." variant="primary" size="md" loading />
          <Button label="Disabled" variant="primary" size="md" disabled />
        </Section>

        {/* TEXT INPUT */}
        <Section title="TEXT INPUT">
          <TextInput
            label="Sin estado"
            placeholder="Escribe algo..."
            value={inputValue}
            onChangeText={setInputValue}
          />
          <TextInput
            label="Con helper"
            placeholder="tu@correo.com"
            helper="Nunca compartiremos tu correo."
            keyboardType="email-address"
          />
          <TextInput
            label="Con error"
            placeholder="Ingresa un valor"
            error="Este campo es requerido"
            value=""
          />
          <TextInput
            label="Contraseña"
            placeholder="••••••••"
            secureTextEntry
            value={passwordValue}
            onChangeText={setPasswordValue}
          />
        </Section>

        {/* CARD */}
        <Section title="CARD">
          <Card title="Card básica" subtitle="Subtítulo opcional">
            <ThemedText type="small">Contenido del card. Puede ser cualquier componente.</ThemedText>
          </Card>

          <Card
            title="Con footer"
            subtitle="Padding medium"
            footer={
              <View style={styles.cardFooter}>
                <Button label="Cancelar" variant="ghost" size="sm" />
                <Button label="Confirmar" variant="primary" size="sm" />
              </View>
            }
          >
            <ThemedText type="small">
              Los footers sirven para acciones contextuales dentro del card.
            </ThemedText>
          </Card>

          <Card padding="lg">
            <ThemedText type="smallBold">Sin título, padding large</ThemedText>
            <ThemedText type="small">Útil para contenido destacado sin encabezado.</ThemedText>
          </Card>

          <Card padding="sm">
            <ThemedText type="small">Padding small — compacto para listas.</ThemedText>
          </Card>
        </Section>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.four,
  },
  pageTitle: {
    marginBottom: Spacing.two,
  },
  swatchRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.three,
  },
  swatch: {
    alignItems: "center",
    borderRadius: Radius.sm,
    borderWidth: 1,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  swatchText: {
    flex: 1,
    gap: 2,
  },
  scaleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.two,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.three,
  },
  section: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    marginBottom: Spacing.one,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: Spacing.two,
  },
});

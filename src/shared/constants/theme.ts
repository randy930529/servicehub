/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * Semantic colour tokens, one set per scheme.
 *
 * Every name says what the colour is *for*, never what it looks like: a
 * component asking for `danger` keeps working when the red changes, while one
 * asking for `#ef4444` has to be found and edited. That is the whole trade.
 *
 * The values are not taste. `__tests__/shared/lib/contrast.test.ts` asserts
 * every text/surface pair in here against WCAG AA, and picking them is what
 * turned up three failures that had been shipping for months — see
 * `docs/design-system/tokens.md`.
 */
export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',

    /**
     * Fill behind a label — buttons, selected chips, the sender's own chat
     * bubble. Darker than the brand accent on purpose: white on `#3c87f7` is
     * 3.50:1 and fails AA, which is what every primary button in the app used
     * to be.
     */
    brand: '#2563eb',
    brandPressed: '#1d4ed8',
    /** Text and icons on a `brand` fill. */
    onBrand: '#ffffff',
    /** Secondary text on a `brandPressed` fill (timestamps, "visto"). */
    onBrandMuted: '#dbeafe',
    /**
     * Brand-coloured *text* on the page: links, ghost and outline labels.
     * Separate from `brand` because a fill and a word have different jobs,
     * and in light mode the readable shade is darker than the identity one.
     */
    brandText: '#2563eb',
    /**
     * The identity blue. Decoration only — unread dots, map pins, spinners —
     * where nothing is written on top and 3:1 is the bar that applies.
     */
    brandAccent: '#3c87f7',

    danger: '#dc2626',
    dangerPressed: '#b91c1c',
    onDanger: '#ffffff',
    /** Error text on the page or on a card. */
    dangerText: '#b91c1c',
    warningText: '#854d0e',
    successText: '#166534',

    /** Hairlines and idle input borders. Decorative; conveys no state. */
    border: '#E0E1E6',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',

    // A fill's contrast is against its own label, not the page, so these four
    // are deliberately identical in both schemes: a button looks like a
    // button.
    brand: '#2563eb',
    brandPressed: '#1d4ed8',
    onBrand: '#ffffff',
    onBrandMuted: '#dbeafe',

    // These are *on the page*, so they have to lighten when the page darkens.
    brandText: '#60a5fa',
    brandAccent: '#3c87f7',

    danger: '#dc2626',
    dangerPressed: '#b91c1c',
    onDanger: '#ffffff',
    dangerText: '#f87171',
    warningText: '#fbbf24',
    successText: '#4ade80',

    border: '#2E3135',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/**
 * Corner radii.
 *
 * Four steps, because the app only ever wanted four, and a scale with a step
 * nobody uses is a scale people start rounding off by hand again.
 */
export const Radius = {
  /** Chips, small buttons. */
  sm: 8,
  /** Default: buttons, inputs. */
  md: 12,
  /** Cards and bubbles. */
  lg: 16,
  /** Avatars, dots, anything meant to read as a circle. */
  full: 999,
} as const;

/**
 * The type scale, as data.
 *
 * `ThemedText` renders these, and screens that need a one-off heading read
 * from here instead of writing `fontSize: 34` inline — which is how a design
 * system drifts back into a pile of magic numbers.
 */
export const Typography = {
  title: { fontSize: 34, lineHeight: 40, fontWeight: '700' },
  subtitle: { fontSize: 24, lineHeight: 32, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '500' },
  small: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  smallBold: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
} as const;

export type TypographyVariant = keyof typeof Typography;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

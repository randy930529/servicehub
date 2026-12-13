/**
 * WCAG contrast arithmetic.
 *
 * Here so the palette can be *checked* rather than eyeballed. A colour that
 * looks fine on the designer's laptop at full brightness is a colour someone
 * cannot read outdoors, and the only way that stops being an opinion is to
 * compute it. `__tests__/shared/lib/contrast.test.ts` turns these numbers into
 * an invariant over every token pair in `theme.ts`.
 *
 * Reference: WCAG 2.2, §1.4.3 (text) and §1.4.11 (non-text).
 */

/** AA for body text, and the bar every text/background pair here must clear. */
export const AA_TEXT = 4.5;

/** AA for large text (18pt+, or 14pt bold) and for UI components and borders. */
export const AA_LARGE = 3;

/** AAA for body text. The main text/background pair should reach this. */
export const AAA_TEXT = 7;

type RgbType = { r: number; g: number; b: number };

/** Accepts `#rgb` and `#rrggbb`. Anything else is a programming error. */
export function parseHex(hex: string): RgbType {
  const value = hex.replace("#", "");

  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;

  if (full.length !== 6 || !/^[0-9a-f]{6}$/i.test(full)) {
    throw new Error(`Not a hex colour: ${hex}`);
  }

  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

/**
 * Relative luminance, per WCAG.
 *
 * The gamma step is what makes this different from averaging the channels:
 * human eyes are far more sensitive to green, and to differences in the dark
 * end, so a naive average calls pairs readable that are not.
 */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex);

  const channel = (value: number) => {
    const srgb = value / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/**
 * Contrast between two colours, from 1 (identical) to 21 (black on white).
 *
 * Order does not matter, which is why the lighter one is worked out here
 * rather than left to the caller to get right.
 */
export function contrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);

  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);

  return (lighter + 0.05) / (darker + 0.05);
}

/** Rounded to two decimals, for messages a human has to read. */
export function formatRatio(a: string, b: string): string {
  return `${contrastRatio(a, b).toFixed(2)}:1`;
}

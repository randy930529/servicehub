import { describe, expect, test } from "@jest/globals";

import { Colors } from "@/shared/constants/theme";
import {
  AA_LARGE,
  AA_TEXT,
  AAA_TEXT,
  contrastRatio,
  formatRatio,
  parseHex,
  relativeLuminance,
} from "@/shared/lib/contrast";

/**
 * The palette, checked rather than eyeballed.
 *
 * This is the accessibility deliverable: not a one-off audit somebody did
 * once, but a rule that fails the build the next time a colour is nudged for
 * looks. Writing it is what turned up three pairs that had been shipping
 * below AA — the primary button label among them.
 *
 * Text is checked against **both** the page background and the card surface,
 * because that is where text actually sits. A colour that passes on white and
 * fails on a card is a colour that fails.
 */

const SCHEMES = ["light", "dark"] as const;

describe("contrast arithmetic", () => {
  test("black on white is the maximum", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });

  test("a colour against itself is the minimum", () => {
    expect(contrastRatio("#3c87f7", "#3c87f7")).toBeCloseTo(1, 5);
  });

  test("order does not change the answer", () => {
    expect(contrastRatio("#2563eb", "#ffffff")).toBeCloseTo(
      contrastRatio("#ffffff", "#2563eb"),
      10,
    );
  });

  test("weights green far above blue, as eyes do", () => {
    // A naive channel average would call these equal and pass pairs nobody
    // can read.
    expect(relativeLuminance("#00ff00")).toBeGreaterThan(
      relativeLuminance("#0000ff"),
    );
  });

  test("understands the three-digit form", () => {
    expect(parseHex("#fff")).toEqual(parseHex("#ffffff"));
  });

  test("refuses something that is not a colour", () => {
    expect(() => parseHex("brand")).toThrow();
  });
});

describe.each(SCHEMES)("palette: %s", (scheme) => {
  const c = Colors[scheme];
  const surfaces: [string, string][] = [
    ["background", c.background],
    ["card", c.backgroundElement],
  ];

  test("body text reaches AAA on the page", () => {
    expect(contrastRatio(c.text, c.background)).toBeGreaterThanOrEqual(
      AAA_TEXT,
    );
  });

  describe.each(surfaces)("on the %s", (_name, surface) => {
    test.each([
      ["text", c.text],
      ["textSecondary", c.textSecondary],
      ["brandText", c.brandText],
      ["dangerText", c.dangerText],
      ["warningText", c.warningText],
      ["successText", c.successText],
    ])("%s meets AA", (_token, colour) => {
      // The ratio goes in the name so a failure says how far off it is
      // without anyone having to go and compute it.
      expect({
        pair: `${colour} on ${surface}`,
        ratio: formatRatio(colour, surface),
        passes: contrastRatio(colour, surface) >= AA_TEXT,
      }).toMatchObject({ passes: true });
    });
  });

  test.each([
    ["onBrand", c.onBrand, "brand", c.brand],
    ["onBrand", c.onBrand, "brandPressed", c.brandPressed],
    ["onBrandMuted", c.onBrandMuted, "brandPressed", c.brandPressed],
    ["onDanger", c.onDanger, "danger", c.danger],
    ["onDanger", c.onDanger, "dangerPressed", c.dangerPressed],
  ])("%s on %s meets AA", (_fgName, fg, _bgName, bg) => {
    // A label's contrast is against the fill it sits on, not the page, which
    // is why these are the same in both schemes.
    expect({
      pair: `${fg} on ${bg}`,
      ratio: formatRatio(fg, bg),
      passes: contrastRatio(fg, bg) >= AA_TEXT,
    }).toMatchObject({ passes: true });
  });

  test("a focused or errored border is distinguishable from the page", () => {
    // Non-text, so AA large applies: these borders carry state, and a state
    // nobody can see is not a state.
    expect(contrastRatio(c.brand, c.background)).toBeGreaterThanOrEqual(
      AA_LARGE,
    );
    expect(contrastRatio(c.danger, c.background)).toBeGreaterThanOrEqual(
      AA_LARGE,
    );
  });

  test("the identity accent is only ever decoration", () => {
    // Documented rather than enforced by the type system: `brandAccent` is
    // the one token that does not clear AA for text, which is exactly why
    // nothing is allowed to write on it.
    expect(contrastRatio(c.onBrand, c.brandAccent)).toBeLessThan(AA_TEXT);
  });
});

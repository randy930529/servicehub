const { by, device, element, expect: detoxExpect } = require("detox");

/**
 * The first end-to-end case: can somebody actually get in?
 *
 * Deliberately the sign-in flow rather than something deeper. It is the one
 * path every other path depends on, it crosses every layer the unit tests
 * stub out — the real keyboard, the real network, SecureStore, the router —
 * and if it breaks, nothing else about the app matters.
 *
 * It needs the backend running (`docker compose up -d`) and the app pointed
 * at it, which is why this suite is not part of the blocking CI. See
 * `docs/testing/pipeline.md`.
 */

/**
 * Credentials come from the environment, with no fallback.
 *
 * A default password in a tracked file is a password in the repository,
 * however demo the account is — and the first thing anybody does with a
 * sample credential is reuse it. Failing loudly here is cheaper than
 * explaining later why a scanner lit up.
 */
const DEMO_EMAIL = requireEnv("E2E_EMAIL");
const DEMO_PASSWORD = requireEnv("E2E_PASSWORD");

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. The e2e suite signs in as a real user; export ` +
        "E2E_EMAIL and E2E_PASSWORD before running it.",
    );
  }
  return value;
}

describe("sign in", () => {
  beforeAll(async () => {
    await device.launchApp({ newInstance: true });
  });

  beforeEach(async () => {
    // A fresh launch per case: a session left behind by the previous one
    // would make the next pass for the wrong reason.
    await device.reloadReactNative();
  });

  it("rejects a password that is not the right one", async () => {
    await element(by.id("login-email-input")).typeText(DEMO_EMAIL);
    await element(by.id("login-password-input")).typeText("no-es-la-mia");
    await element(by.id("login-submit-button")).tap();

    // The message, not just "did not navigate": an app that silently does
    // nothing on a wrong password is indistinguishable from one that hung.
    await detoxExpect(element(by.id("login-server-error"))).toBeVisible();
  });

  it("signs in and lands on the app", async () => {
    await element(by.id("login-email-input")).typeText(DEMO_EMAIL);
    await element(by.id("login-password-input")).typeText(DEMO_PASSWORD);
    await element(by.id("login-submit-button")).tap();

    // An element that only exists past the auth gate. The tab bar itself
    // would be the obvious anchor, but it is a native component with no
    // testID to give.
    await detoxExpect(element(by.id("home-playground-link"))).toBeVisible();
  });
});

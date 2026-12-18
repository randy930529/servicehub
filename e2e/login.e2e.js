const { describe, beforeAll, beforeEach, it } = require("@jest/globals");
const {
  by,
  device,
  element,
  expect: detoxExpect,
  waitFor,
} = require("detox");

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
const DEMO_EMAIL = requireEmail();
const DEMO_PASSWORD = requirePassword();

function requireEmail() {
  const value = process.env.E2E_EMAIL;
  if (!value) {
    throw new Error(
      "E2E_EMAIL is not set. The e2e suite signs in as a real user; export " +
        "E2E_EMAIL and E2E_PASSWORD before running it.",
    );
  }
  return value;
}

function requirePassword() {
  const value = process.env.E2E_PASSWORD;
  if (!value) {
    throw new Error(
      "E2E_PASSWORD is not set. The e2e suite signs in as a real user; export " +
        "E2E_EMAIL and E2E_PASSWORD before running it.",
    );
  }
  return value;
}

/**
 * A development build loads nothing on its own.
 *
 * It opens the dev client's server picker and waits for a human to tap
 * "Connect", so Detox ends up waiting for an app that never started — which
 * is why `launchApp` times out at 120 s instead of failing with something
 * readable. Handing it the Metro URL is what that tap does.
 *
 * A release build embeds the bundle and needs none of this; leave
 * `E2E_DEV_SERVER_URL` unset there.
 */
const DEV_SERVER_URL = process.env.E2E_DEV_SERVER_URL;

/** Slides in the onboarding carousel; the last button goes to login. */
const ONBOARDING_SLIDES = 3;

/**
 * `delete: true` wipes the app's data before launching.
 *
 * Without it the suite inherits whatever the last person left on the device —
 * and a saved session sends the app straight past the login screen, so the
 * test fails looking for an input that was never going to be there. A test
 * that depends on the state the previous run left behind is not a test.
 */
function launchOptions() {
  const base = { newInstance: true, delete: true };
  if (!DEV_SERVER_URL) return base;
  return {
    ...base,
    url: `servicehub://expo-development-client/?url=${encodeURIComponent(DEV_SERVER_URL)}`,
  };
}

describe("sign in", () => {
  beforeAll(async () => {
    await device.launchApp(launchOptions());
  });

  beforeEach(async () => {
    // A fresh launch per case: a session left behind by the previous one
    // would make the next pass for the wrong reason.
    await device.reloadReactNative();

    // **The app does not gate on auth.** A signed-out launch lands on the
    // tabs, not on the login screen, so this suite walks the path a person
    // actually has: Home → Onboarding → "Saltar" → login.
    //
    // A deep link would be shorter, but on a development build the one URL
    // slot is already spent pointing the dev client at Metro, and Detox's
    // `openURL` is swallowed by the dev client rather than routed. Tapping
    // through is also the truer test: it exercises the navigation, which a
    // deep link skips.
    await element(by.id("home-onboarding-link")).tap();

    // "Siguiente" through every slide rather than "Saltar": on a development
    // build the dev client's floating menu button sits exactly on top of
    // "Saltar" in the top-right corner and eats the tap. The bottom button
    // is unobstructed, and walking the slides is closer to what a first-time
    // user does anyway.
    for (let i = 0; i < ONBOARDING_SLIDES; i += 1) {
      await element(by.id("onboarding-next")).tap();
    }

    await waitFor(element(by.id("login-email-input")))
      .toBeVisible()
      .withTimeout(15000);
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

import { useRouter, useSegments } from "expo-router";
import { useEffect } from "react";

import { useAuthStore } from "../stores/auth.store";

/**
 * The route group anyone may reach without a session.
 *
 * `(auth)` holds login, register and onboarding — the three screens whose
 * whole purpose is to be seen by someone who is not signed in.
 */
export const PUBLIC_GROUP = "(auth)";

/**
 * Sends a visitor without a session to the login screen.
 *
 * Until this existed the app had no gate at all: the tabs were the entry
 * route and a signed-out launch landed on Home. Every request from there
 * failed with a 401, so nothing of anyone else's was ever shown — but the
 * app happily rendered its own shell to a stranger, and "the API will say no"
 * is not an access rule, it is a coincidence of where the data lives.
 *
 * **It waits for hydration.** The token is read from SecureStore
 * asynchronously, so redirecting before `isHydrated` would throw a returning
 * user out to login on every cold start — the exact bug this is meant to
 * prevent, in reverse.
 *
 * **It only gates one direction.** A signed-in person inside `(auth)` is left
 * alone, because onboarding lives there and Home links to it on purpose.
 * Bouncing them out would break a working screen to enforce a tidiness nobody
 * asked for; the login screen already navigates away by itself on success.
 */
export function useAuthGate(): void {
  const router = useRouter();
  const segments = useSegments();

  const isHydrated = useAuthStore((state) => state.isHydrated);
  const token = useAuthStore((state) => state.token);

  useEffect(() => {
    if (!isHydrated) return;

    const inPublicGroup = segments[0] === PUBLIC_GROUP;
    if (!token && !inPublicGroup) {
      router.replace("/(auth)/login");
    }
  }, [isHydrated, token, segments, router]);
}

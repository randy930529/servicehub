import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";

const mockReplace = jest.fn();
let mockSegments: string[] = [];

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn(), back: jest.fn() }),
  useSegments: () => mockSegments,
}));

import { useAuthGate } from "@/features/auth/hooks/use-auth-gate";
import { useAuthStore } from "@/features/auth/stores/auth.store";

/**
 * The gate, which is the only thing standing between a stranger and the app.
 *
 * The two failures worth preventing are opposites, and both are easy to ship:
 * letting a signed-out visitor through, and throwing a signed-in person out
 * to login on every cold start because the token had not been read off disk
 * yet.
 */

function setSession({
  isHydrated,
  token,
}: {
  isHydrated: boolean;
  token: string | null;
}) {
  useAuthStore.setState({ isHydrated, token });
}

beforeEach(() => {
  mockReplace.mockReset();
  mockSegments = [];
  useAuthStore.setState({ isHydrated: false, token: null, user: null });
});

describe("useAuthGate", () => {
  test("waits for hydration before deciding anything", async () => {
    // The token lives in SecureStore and the read is async. Acting on the
    // not-yet-loaded `null` would sign out every returning user.
    mockSegments = ["(tabs)"];
    setSession({ isHydrated: false, token: null });

    await renderHook(() => useAuthGate());

    expect(mockReplace).not.toHaveBeenCalled();
  });

  test("sends a visitor with no session to login", async () => {
    mockSegments = ["(tabs)"];
    setSession({ isHydrated: true, token: null });

    await renderHook(() => useAuthGate());

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/login");
  });

  test("gates every protected route, not just the tabs", async () => {
    // A deep link to a detail screen has to be gated too; gating only the
    // tabs would leave every other route open to anyone with the URL.
    mockSegments = ["my-reservations"];
    setSession({ isHydrated: true, token: null });

    await renderHook(() => useAuthGate());

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/login");
  });

  test("leaves a signed-out visitor alone inside the auth group", async () => {
    // Otherwise login would redirect to itself, forever.
    mockSegments = ["(auth)"];
    setSession({ isHydrated: true, token: null });

    await renderHook(() => useAuthGate());

    expect(mockReplace).not.toHaveBeenCalled();
  });

  test("lets a signed-in person stay where they are", async () => {
    mockSegments = ["(tabs)"];
    setSession({ isHydrated: true, token: "a-token" });

    await renderHook(() => useAuthGate());

    expect(mockReplace).not.toHaveBeenCalled();
  });

  test("does not bounce a signed-in person out of onboarding", async () => {
    // Onboarding lives in `(auth)` and Home links to it on purpose. Kicking
    // them out would break a working screen to enforce a tidiness nobody
    // asked for.
    mockSegments = ["(auth)"];
    setSession({ isHydrated: true, token: "a-token" });

    await renderHook(() => useAuthGate());

    expect(mockReplace).not.toHaveBeenCalled();
  });

  test("sends them to login the moment the session goes away", async () => {
    mockSegments = ["(tabs)"];
    setSession({ isHydrated: true, token: "a-token" });

    const { rerender } = await renderHook(() => useAuthGate());
    expect(mockReplace).not.toHaveBeenCalled();

    // What a logout looks like from here.
    setSession({ isHydrated: true, token: null });
    await rerender({});

    expect(mockReplace).toHaveBeenCalledWith("/(auth)/login");
  });
});

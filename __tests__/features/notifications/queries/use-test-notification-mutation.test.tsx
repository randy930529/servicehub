import type { ReactNode } from "react";

import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

jest.mock("@/features/notifications/domain/use-cases", () => ({
  sendTestNotification: jest.fn(),
  registerDevice: jest.fn(),
  unregisterDevice: jest.fn(),
}));

import { sendTestNotification } from "@/features/notifications/domain/use-cases";
import { useTestNotificationMutation } from "@/features/notifications/queries/use-test-notification-mutation";

/**
 * The test-push button.
 *
 * Small, and it had no test at all — the kind of file that only shows up
 * once coverage counts what nobody imports. What is worth holding is that
 * it passes the caller's options straight through and reports a failure
 * instead of swallowing it: this is the button somebody presses when push
 * is already not working.
 */

const mockSend = sendTestNotification as jest.MockedFunction<
  typeof sendTestNotification
>;

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  mockSend.mockReset();
});

describe("useTestNotificationMutation", () => {
  test("sends with no options at all", async () => {
    mockSend.mockResolvedValue({ sent: 1, failed: 0, devices: 1, removedTokens: 0 });

    const { result } = await renderHook(() => useTestNotificationMutation(), {
      wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync(undefined);
    });

    expect(mockSend).toHaveBeenCalledWith(undefined);
  });

  test("passes the title, body and url through untouched", async () => {
    mockSend.mockResolvedValue({ sent: 1, failed: 0, devices: 1, removedTokens: 0 });

    const { result } = await renderHook(() => useTestNotificationMutation(), {
      wrapper,
    });

    const options = { title: "Hola", body: "Prueba", url: "/chat" };
    await act(async () => {
      await result.current.mutateAsync(options);
    });

    expect(mockSend).toHaveBeenCalledWith(options);
  });

  test("surfaces a failure rather than reporting success", async () => {
    // This is the button somebody presses *because* push is broken; it
    // saying "listo" would be the worst possible answer.
    mockSend.mockRejectedValue(new Error("no devices"));

    const { result } = await renderHook(() => useTestNotificationMutation(), {
      wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync(undefined).catch(() => undefined);
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

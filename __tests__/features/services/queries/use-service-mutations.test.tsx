import type { ReactNode } from "react";

import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

jest.mock("@/features/services/domain/use-cases", () => ({
  deleteService: jest.fn(),
  updateService: jest.fn(),
  createService: jest.fn(),
  getServices: jest.fn(),
  getService: jest.fn(),
}));

import { deleteService } from "@/features/services/domain/use-cases";
import { servicesKeys } from "@/features/services/queries/keys";
import { useDeleteServiceMutation } from "@/features/services/queries/use-service-mutations";

/**
 * Deleting a service, and what it does to the cache.
 *
 * The mutation itself is three lines; the line that matters is the one that
 * evicts the detail entry. Without it a deleted service stays readable from
 * the cache — a screen that opens on something the server no longer has.
 */

const mockDeleteService = deleteService as jest.MockedFunction<
  typeof deleteService
>;

const SERVICE_ID = "svc_1";

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  mockDeleteService.mockReset();
});

describe("useDeleteServiceMutation", () => {
  test("evicts the deleted service from the cache", async () => {
    client.setQueryData(servicesKeys.detail(SERVICE_ID), { id: SERVICE_ID });
    mockDeleteService.mockResolvedValue(SERVICE_ID);

    const { result } = await renderHook(() => useDeleteServiceMutation(), {
      wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync(SERVICE_ID);
    });

    await waitFor(() =>
      expect(client.getQueryData(servicesKeys.detail(SERVICE_ID))).toBeUndefined(),
    );
  });

  test("leaves the cache alone when the delete failed", async () => {
    // A failed delete is a service that still exists; dropping it from the
    // cache would make the app disagree with the server in the one direction
    // nobody checks.
    client.setQueryData(servicesKeys.detail(SERVICE_ID), { id: SERVICE_ID });
    mockDeleteService.mockRejectedValue(new Error("nope"));

    const { result } = await renderHook(() => useDeleteServiceMutation(), {
      wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync(SERVICE_ID).catch(() => undefined);
    });

    expect(client.getQueryData(servicesKeys.detail(SERVICE_ID))).toEqual({
      id: SERVICE_ID,
    });
  });
});

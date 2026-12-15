import type { ReactNode } from "react";

import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";

jest.mock("@/features/reservations/domain/use-cases", () => ({
  getReservations: jest.fn(),
  createReservation: jest.fn(),
  cancelReservation: jest.fn(),
  confirmReservation: jest.fn(),
  getAvailability: jest.fn(),
}));

import { getReservations } from "@/features/reservations/domain/use-cases";
import { reservationsKeys } from "@/features/reservations/queries/keys";
import { useReservationsQuery } from "@/features/reservations/queries/use-reservations-query";

/**
 * The default call, which every screen makes before it knows which side the
 * person is looking at.
 *
 * The filters argument is optional, and the key factory has to produce a
 * stable key for "no filters" — two different keys for the same request
 * would mean two cache entries and a list that flickers between them.
 */

const mockGetReservations = getReservations as jest.MockedFunction<
  typeof getReservations
>;

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  mockGetReservations.mockReset();
  mockGetReservations.mockResolvedValue([]);
});

describe("useReservationsQuery", () => {
  test("asks for everything when given no filters", async () => {
    const { result } = await renderHook(() => useReservationsQuery(), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetReservations).toHaveBeenCalledWith({});
  });

  test("caches the unfiltered list under its own key", async () => {
    await renderHook(() => useReservationsQuery(), { wrapper });

    await waitFor(() =>
      expect(client.getQueryData(reservationsKeys.list({}))).toEqual([]),
    );
  });

  test("a filtered list is a different cache entry", async () => {
    // Otherwise "Reservé" and "Me reservaron" would overwrite each other.
    await renderHook(() => useReservationsQuery({ role: "provider" }), {
      wrapper,
    });

    await waitFor(() =>
      expect(
        client.getQueryData(reservationsKeys.list({ role: "provider" })),
      ).toEqual([]),
    );
    expect(client.getQueryData(reservationsKeys.list({}))).toBeUndefined();
  });
});

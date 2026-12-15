import { afterAll, afterEach, beforeAll, describe, expect, test } from "@jest/globals";
import { HttpResponse, http } from "msw";

import { getReservations } from "@/features/reservations/domain/use-cases";
import { apiUrl, server } from "../../../helpers/msw-server";

/**
 * How the filters reach the wire.
 *
 * The call with no arguments at all was never exercised, which is the one
 * the first render of "Mis reservas" makes. Its default has to produce a
 * plain request, not `?role=undefined` — a query string the server would be
 * entitled to reject.
 */

const RESERVATIONS_URL = apiUrl("/api/reservations");

function apiReservation(over: Record<string, unknown> = {}) {
  return {
    _id: "res_1",
    service: { id: "svc_1", name: "Limpieza de hogar", imageUrl: null },
    customerId: "cus_1",
    providerId: "pro_1",
    scheduledFor: "2026-12-20T15:00:00.000Z",
    status: "pending",
    priceAtBookingCents: 45000,
    cancelledAt: null,
    ...over,
  };
}

/** The query string the client actually sent. */
let lastQuery = "";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  lastQuery = "";
});
afterAll(() => server.close());

function respondWith(data: Record<string, unknown>[]) {
  server.use(
    http.get(RESERVATIONS_URL, ({ request }) => {
      lastQuery = new URL(request.url).search;
      return HttpResponse.json({ data });
    }),
  );
}

describe("getReservations", () => {
  test("asks for nothing in particular when called with no filters", async () => {
    respondWith([apiReservation()]);

    const reservations = await getReservations();

    expect(reservations).toHaveLength(1);
    // No `undefined` smuggled into the query string.
    expect(lastQuery).not.toContain("undefined");
  });

  test("passes the role through", async () => {
    respondWith([]);

    await getReservations({ role: "provider" });

    expect(lastQuery).toContain("role=provider");
  });

  test("passes a status filter through", async () => {
    respondWith([]);

    await getReservations({ status: "cancelled" });

    expect(lastQuery).toContain("status=cancelled");
  });

  test("maps the API shape onto the domain one", async () => {
    respondWith([apiReservation()]);

    const [reservation] = await getReservations();

    expect(reservation.id).toBe("res_1");
    expect(reservation.service.name).toBe("Limpieza de hogar");
    expect(reservation.priceAtBookingCents).toBe(45000);
    expect(reservation.cancelledAt).toBeNull();
  });

  test("comes back empty rather than undefined when there is nothing", async () => {
    respondWith([]);

    await expect(getReservations()).resolves.toEqual([]);
  });
});

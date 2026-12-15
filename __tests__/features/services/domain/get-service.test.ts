import { afterAll, afterEach, beforeAll, describe, expect, test } from "@jest/globals";
import { HttpResponse, http } from "msw";

import { getService } from "@/features/services/domain/use-cases";
import { ApiError } from "@/shared/lib/api-error";
import { apiUrl, server } from "../../../helpers/msw-server";

/**
 * The use-case behind the edit form's prefill.
 *
 * It had no test at all, which only became visible once coverage started
 * counting files nobody imports. The mapping is the part worth pinning:
 * the form shows what this returns, so a field dropped here is a field
 * silently erased the next time somebody saves.
 */

const SERVICE_ID = "6a7607b2caec07d0a2ab5383";
const SERVICE_URL = apiUrl(`/api/services/${SERVICE_ID}`);

function apiService(over: Record<string, unknown> = {}) {
  return {
    _id: SERVICE_ID,
    name: "Limpieza de hogar",
    description: "Una descripción suficientemente larga para el formulario.",
    category: "hogar",
    priceFromCents: 45000,
    rating: 4.8,
    providerName: "CleanPro",
    imageUrl: "http://localhost:9000/service-images/a.jpg",
    ownerId: "owner_1",
    location: { lat: 20.6597, lng: -103.3496 },
    ...over,
  };
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("getService", () => {
  test("maps the API shape onto the domain one", async () => {
    server.use(
      http.get(SERVICE_URL, () =>
        HttpResponse.json({ service: apiService() }),
      ),
    );

    const service = await getService(SERVICE_ID);

    expect(service.id).toBe(SERVICE_ID);
    expect(service.name).toBe("Limpieza de hogar");
    expect(service.priceFromCents).toBe(45000);
    expect(service.ownerId).toBe("owner_1");
  });

  test("keeps a service with no photo and no location", async () => {
    // Both are optional, and a missing one must not come back as the string
    // "undefined" in a form field.
    server.use(
      http.get(SERVICE_URL, () =>
        HttpResponse.json({
          service: apiService({ imageUrl: null, location: null }),
        }),
      ),
    );

    const service = await getService(SERVICE_ID);

    expect(service.imageUrl).toBeNull();
    expect(service.location).toBeNull();
  });

  test("surfaces a 404 as an ApiError instead of a broken object", async () => {
    server.use(
      http.get(SERVICE_URL, () =>
        HttpResponse.json({ error: "Not found" }, { status: 404 }),
      ),
    );

    await expect(getService(SERVICE_ID)).rejects.toBeInstanceOf(ApiError);
  });
});

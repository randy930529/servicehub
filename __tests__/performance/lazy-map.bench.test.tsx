import type { ReactElement } from "react";

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";

import type { Service, ServicePage } from "@/features/services/domain/types";
import { getServices } from "@/features/services/domain/use-cases";
import { CatalogScreen } from "@/features/services/screens/catalog-screen";

/**
 * Is the map actually deferred, or only wrapped in something that looks like
 * it is?
 *
 * `react-native-maps` is the heaviest dependency here and the catalog is a tab
 * the app lands on. Expo's Metro config sets `inlineRequires: false` for
 * production, so a top-level import is evaluated during startup whether or not
 * anyone opens the map.
 *
 * This counts module *evaluations*, not renders: the mock below increments on
 * the module body running, which is exactly the cost being moved off the
 * startup path. A `lazy()` that someone later turns back into a plain import
 * fails here.
 */

const evaluations = { reactNativeMaps: 0 };

jest.mock("react-native-maps", () => {
  // The module body. Running this at all is the cost being measured.
  evaluations.reactNativeMaps += 1;

  const React = require("react") as typeof import("react");
  const MapView = () => React.createElement("MapView" as never);

  return {
    __esModule: true,
    default: MapView,
    Marker: () => null,
    PROVIDER_GOOGLE: "google",
  };
});

jest.mock("@/features/services/domain/use-cases", () => ({
  getServices: jest.fn(),
}));

const mockGetServices = getServices as jest.MockedFunction<typeof getServices>;

function service(index: number): Service {
  return {
    id: `svc-${index}`,
    name: `Servicio ${index}`,
    description: "desc",
    category: "hogar",
    priceFromCents: 45000,
    rating: 4.5,
    ratingAverage: 4.5,
    reviewCount: 1,
    providerName: "Proveedor",
    imageUrl: null,
    ownerId: null,
    location: null,
  };
}

function page(items: Service[]): ServicePage {
  return { items, page: 1, hasNextPage: false, total: items.length };
}

const clients: QueryClient[] = [];

function renderCatalog(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const report: string[] = [];

beforeEach(() => {
  mockGetServices.mockReset();
  mockGetServices.mockResolvedValue(page([service(0), service(1)]));
});

afterEach(() => {
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

afterAll(() => {
  // eslint-disable-next-line no-console -- the numbers are the point of the file
  console.log(["", "=== module evaluations ===", ...report, ""].join("\n"));
});

describe("react-native-maps evaluation", () => {
  test("is not evaluated while the catalog shows the list", async () => {
    const { findByTestId } = await renderCatalog(<CatalogScreen />);
    await findByTestId("catalog-list");

    report.push(`list view: react-native-maps evaluated ${evaluations.reactNativeMaps}×`);
    expect(evaluations.reactNativeMaps).toBe(0);
  });

  test("is evaluated once the map view is asked for", async () => {
    const { findByTestId, getByTestId } = await renderCatalog(
      <CatalogScreen />,
    );
    await findByTestId("catalog-list");
    expect(evaluations.reactNativeMaps).toBe(0);

    await fireEvent.press(getByTestId("catalog-view-map"));

    // The dynamic import resolves on a microtask, so the module arrives a tick
    // after the press rather than during it.
    await waitFor(() => expect(evaluations.reactNativeMaps).toBe(1));
    report.push(
      `after opening the map: react-native-maps evaluated ${evaluations.reactNativeMaps}×`,
    );
  });
});

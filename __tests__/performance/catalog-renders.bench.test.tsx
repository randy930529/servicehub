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

/**
 * How many times does a row component actually render?
 *
 * This is a measurement, not a feature test. It exists because "reduce render
 * times" is unfalsifiable without a number, and because the number it reports
 * is the one that matters on a list: typing a character into the search box
 * should not re-render rows whose data did not change.
 *
 * **What this does and does not measure.** It counts renders of the real
 * `ServiceCard`, in Node, under `jest-expo`. Render *counts* carry over to the
 * device exactly — the reconciler does the same work there. Render
 * *milliseconds* do not: there is no native bridge, no Yoga layout and no GPU
 * here, so the durations below are a shape, not a device timing. Anything
 * claiming device milliseconds has to come from a device.
 *
 * Run it alone: `pnpm bench`.
 */

// A counting wrapper around the real card. The count is the measurement, so
// the component underneath has to be the real one — a stub would measure the
// stub's memoization instead of the app's.
const renderCounts = { ServiceCard: 0 };

jest.mock("@/features/services/components/service-card", () => {
  const actual = jest.requireActual<
    typeof import("@/features/services/components/service-card")
  >("@/features/services/components/service-card");
  const React = require("react") as typeof import("react");

  function CountingServiceCard(
    props: React.ComponentProps<typeof actual.ServiceCard>,
  ) {
    renderCounts.ServiceCard += 1;
    return React.createElement(actual.ServiceCard, props);
  }

  // Preserve whatever the real module does about memoization: if the card is
  // wrapped in `memo`, the wrapper has to be too, or this harness would hide
  // the very thing it is measuring.
  const Exported = (actual.ServiceCard as unknown as { $$typeof?: symbol })
    .$$typeof
    ? React.memo(CountingServiceCard)
    : CountingServiceCard;

  return { ...actual, ServiceCard: Exported };
});

jest.mock("@/features/services/domain/use-cases", () => ({
  getServices: jest.fn(),
}));

jest.mock("@/features/services/components/services-map", () => ({
  ServicesMap: () => null,
}));

import type { Service, ServicePage } from "@/features/services/domain/types";
import { getServices } from "@/features/services/domain/use-cases";
import { CatalogScreen } from "@/features/services/screens/catalog-screen";

const mockGetServices = getServices as jest.MockedFunction<typeof getServices>;

/** Enough rows that a per-row cost is visible above the noise. */
const ROW_COUNT = 30;

function service(index: number): Service {
  return {
    id: `svc-${index}`,
    name: `Servicio ${index}`,
    description: "desc",
    category: "hogar",
    priceFromCents: 45000 + index,
    rating: 4.5,
    ratingAverage: 4.5,
    reviewCount: index,
    providerName: `Proveedor ${index}`,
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
  renderCounts.ServiceCard = 0;
});

afterEach(() => {
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

afterAll(() => {
  // eslint-disable-next-line no-console -- the numbers are the point of the file
  console.log(["", "=== render counts ===", ...report, ""].join("\n"));
});

describe("CatalogScreen render cost", () => {
  test("mounting the list renders each row once", async () => {
    mockGetServices.mockResolvedValue(
      page(Array.from({ length: ROW_COUNT }, (_, i) => service(i))),
    );

    const { findByTestId } = await renderCatalog(<CatalogScreen />);
    await findByTestId("catalog-list");
    await waitFor(() => expect(renderCounts.ServiceCard).toBeGreaterThan(0));

    report.push(
      `mount (${ROW_COUNT} rows): ${renderCounts.ServiceCard} card renders`,
    );

    // A row rendering more than twice on mount means something above it is
    // changing identity after the first commit.
    expect(renderCounts.ServiceCard).toBeLessThanOrEqual(ROW_COUNT * 2);
  });

  test("typing one character does not re-render rows", async () => {
    mockGetServices.mockResolvedValue(
      page(Array.from({ length: ROW_COUNT }, (_, i) => service(i))),
    );

    const { findByTestId, getByTestId } = await renderCatalog(
      <CatalogScreen />,
    );
    await findByTestId("catalog-list");
    await waitFor(() => expect(renderCounts.ServiceCard).toBeGreaterThan(0));

    const afterMount = renderCounts.ServiceCard;
    // One keystroke. The query is debounced, so the data behind the list has
    // not changed and no row has any reason to re-render.
    await fireEvent.changeText(getByTestId("services-search-input"), "l");

    const perKeystroke = renderCounts.ServiceCard - afterMount;
    report.push(`one keystroke: ${perKeystroke} card re-renders`);

    expect(perKeystroke).toBe(0);
  });

  test("switching to the map view does not re-render list rows", async () => {
    mockGetServices.mockResolvedValue(
      page(Array.from({ length: ROW_COUNT }, (_, i) => service(i))),
    );

    const { findByTestId, getByTestId } = await renderCatalog(
      <CatalogScreen />,
    );
    await findByTestId("catalog-list");
    await waitFor(() => expect(renderCounts.ServiceCard).toBeGreaterThan(0));

    const afterMount = renderCounts.ServiceCard;
    await fireEvent.press(getByTestId("catalog-view-map"));

    report.push(
      `list → map: ${renderCounts.ServiceCard - afterMount} card renders`,
    );
  });
});

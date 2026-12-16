import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import {
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react-native";
import { Alert } from "react-native";

import type { Service } from "@/features/services/domain/types";
import { MyServicesScreen } from "@/features/services/screens/my-services-screen";
import { ApiError } from "@/shared/lib/api-error";

const mockPush = jest.fn();
const mockUseServicesQuery = jest.fn();
const mockUseDeleteServiceMutation = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("@/features/services/queries/use-services-query", () => ({
  useServicesQuery: (...args: unknown[]) => mockUseServicesQuery(...args),
}));

jest.mock("@/features/services/queries/use-service-mutations", () => ({
  useDeleteServiceMutation: () => mockUseDeleteServiceMutation(),
}));

const SERVICE: Service = {
  id: "svc-1",
  name: "Limpieza de hogar",
  description: "Limpieza profunda",
  category: "hogar",
  priceFromCents: 45000,
  rating: 4.8,
  ratingAverage: 4.8,
  reviewCount: 3,
  providerName: "CleanPro",
  imageUrl: null,
  ownerId: "provider-1",
  location: null,
};

function queryResult(items: Service[]) {
  return {
    data: { items, total: items.length },
    isPending: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
    isFetching: false,
  };
}

function deleteMutation(mutateAsync: (id: string) => Promise<string>) {
  return { mutateAsync, isPending: false, variables: undefined };
}

function successfulDeleteMutation() {
  return deleteMutation(
    jest
      .fn<(id: string) => Promise<string>>()
      .mockResolvedValue("svc-1"),
  );
}

describe("MyServicesScreen", () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockUseServicesQuery.mockReset();
    mockUseDeleteServiceMutation.mockReset();
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  test("shows the loading state", async () => {
    mockUseServicesQuery.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
      error: null,
      refetch: jest.fn(),
      isFetching: false,
    });
    mockUseDeleteServiceMutation.mockReturnValue(successfulDeleteMutation());

    const loading = await render(<MyServicesScreen />);
    expect(loading.getByTestId("my-services-loading")).toBeTruthy();
  });

  test("shows the empty state and create navigation", async () => {
    mockUseDeleteServiceMutation.mockReturnValue(successfulDeleteMutation());
    mockUseServicesQuery.mockReturnValue(queryResult([]));
    const empty = await render(<MyServicesScreen />);
    expect(empty.getByTestId("my-services-empty")).toBeTruthy();

    await fireEvent.press(empty.getByTestId("my-services-create-button"));
    expect(mockPush).toHaveBeenCalledWith("/service-form");
  });

  test("renders provider services and navigates to edit", async () => {
    mockUseServicesQuery.mockReturnValue(queryResult([SERVICE]));
    mockUseDeleteServiceMutation.mockReturnValue(successfulDeleteMutation());
    const screen = await render(<MyServicesScreen />);

    expect(await screen.findByTestId("my-services-list")).toBeTruthy();
    expect(screen.getByText("Limpieza de hogar")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("edit-service-svc-1"));
    expect(mockPush).toHaveBeenCalledWith("/service-form?id=svc-1");
  });

  test("deletes a service after confirmation", async () => {
    const mutateAsync = jest
      .fn<(id: string) => Promise<string>>()
      .mockResolvedValue("svc-1");
    mockUseServicesQuery.mockReturnValue(queryResult([SERVICE]));
    mockUseDeleteServiceMutation.mockReturnValue(deleteMutation(mutateAsync));
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === "destructive")?.onPress?.();
    });

    const screen = await render(<MyServicesScreen />);
    await fireEvent.press(await screen.findByTestId("delete-service-svc-1"));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith("svc-1"));
  });

  test("shows an authentication notice when deletion returns 401", async () => {
    const mutateAsync = jest
      .fn<(id: string) => Promise<string>>()
      .mockRejectedValue(new ApiError("unauthorized", "client", 401));
    mockUseServicesQuery.mockReturnValue(queryResult([SERVICE]));
    mockUseDeleteServiceMutation.mockReturnValue(deleteMutation(mutateAsync));
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === "destructive")?.onPress?.();
    });

    const screen = await render(<MyServicesScreen />);
    await fireEvent.press(await screen.findByTestId("delete-service-svc-1"));

    expect(
      await screen.findByText("Tu sesión expiró. Inicia sesión de nuevo."),
    ).toBeTruthy();
  });

  test("shows a load error and retries", async () => {
    const refetch = jest.fn();
    mockUseServicesQuery.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error: new ApiError("network down", "network"),
      refetch,
      isFetching: false,
    });
    mockUseDeleteServiceMutation.mockReturnValue(successfulDeleteMutation());

    const screen = await render(<MyServicesScreen />);
    expect(await screen.findByTestId("my-services-error")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("my-services-retry-button"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

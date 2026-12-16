import type { ReactElement } from "react";

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { HttpResponse, http } from "msw";

import { apiUrl, server } from "../helpers/msw-server";

/**
 * The composer, which is the worst case in the app.
 *
 * A conversation is the longest list here, and the text box that re-renders
 * the screen sits directly above it: every character typed used to re-render
 * every mounted bubble. See `catalog-renders.bench.test.tsx` for what these
 * numbers do and do not mean.
 */

jest.mock("@/features/chat/lib/chat-socket", () =>
  require("../helpers/fake-chat-socket"),
);

const renderCounts = { MessageBubble: 0 };

// A counting wrapper around the real bubble — which has to stay the real one,
// or this would measure the stub's memoization instead of the app's.
jest.mock("@/features/chat/components/message-bubble", () => {
  const actual = jest.requireActual<
    typeof import("@/features/chat/components/message-bubble")
  >("@/features/chat/components/message-bubble");
  const React = require("react") as typeof import("react");

  function CountingBubble(
    props: React.ComponentProps<typeof actual.MessageBubble>,
  ) {
    renderCounts.MessageBubble += 1;
    return React.createElement(actual.MessageBubble, props);
  }

  // Mirror whatever the real module does: if the bubble is wrapped in `memo`,
  // the wrapper has to be too — and if it is not, the wrapper must not be
  // either, or an outer memo would bail out and hide the missing one.
  const Exported = (actual.MessageBubble as unknown as { $$typeof?: symbol })
    .$$typeof
    ? React.memo(CountingBubble)
    : CountingBubble;

  return { ...actual, MessageBubble: Exported };
});

import { ChatScreen } from "@/features/chat/screens/chat-screen";
import { resetFakeSocket } from "../helpers/fake-chat-socket";

const PEER_ID = "6ade7f72e292000a0fce6d49";
const CONVERSATION_ID = "6ade7f72e292000a0fce6daa";
const MESSAGES_URL = apiUrl(`/api/conversations/${CONVERSATION_ID}/messages`);

/** A realistic thread, not a toy one. */
const MESSAGE_COUNT = 40;

function apiMessage(index: number) {
  return {
    _id: `msg_${index}`,
    conversationId: CONVERSATION_ID,
    senderId: index % 2 === 0 ? PEER_ID : "me",
    body: `Mensaje ${index}`,
    clientId: null,
    status: "sent" as const,
    createdAt: new Date(Date.UTC(2026, 9, 31, 10, index)).toISOString(),
    readByPeer: false,
  };
}

function mockChatBackend(messages: ReturnType<typeof apiMessage>[]) {
  server.use(
    http.post(apiUrl("/api/conversations"), () =>
      HttpResponse.json({
        conversation: {
          _id: CONVERSATION_ID,
          peer: { _id: PEER_ID, name: "Ana Pérez", avatarUrl: null },
          lastMessage: null,
          hasUnread: false,
          updatedAt: "2026-10-31T10:00:00.000Z",
        },
      }),
    ),
    http.get(MESSAGES_URL, () =>
      HttpResponse.json({
        data: messages,
        meta: {
          page: 1,
          limit: 50,
          total: messages.length,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      }),
    ),
  );
}

const clients: QueryClient[] = [];

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const report: string[] = [];

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));

beforeEach(() => {
  resetFakeSocket();
  renderCounts.MessageBubble = 0;
});

afterEach(() => {
  server.resetHandlers();
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

afterAll(() => {
  server.close();
  // eslint-disable-next-line no-console -- the numbers are the point of the file
  console.log(["", "=== render counts ===", ...report, ""].join("\n"));
});

describe("ChatScreen render cost", () => {
  test("typing in the composer does not re-render the thread", async () => {
    mockChatBackend(
      Array.from({ length: MESSAGE_COUNT }, (_, i) => apiMessage(i)),
    );

    const { findByTestId, getByTestId } = await renderWithClient(
      <ChatScreen peerId={PEER_ID} peerName="Ana Pérez" token="t" />,
    );
    await findByTestId("chat-messages");
    await waitFor(() => expect(renderCounts.MessageBubble).toBeGreaterThan(0));

    const afterMount = renderCounts.MessageBubble;
    report.push(`mount (${MESSAGE_COUNT} messages): ${afterMount} renders`);

    await fireEvent.changeText(getByTestId("chat-input"), "h");
    const first = renderCounts.MessageBubble - afterMount;

    await fireEvent.changeText(getByTestId("chat-input"), "ho");
    await fireEvent.changeText(getByTestId("chat-input"), "hol");
    await fireEvent.changeText(getByTestId("chat-input"), "hola");
    const total = renderCounts.MessageBubble - afterMount;

    report.push(`1 keystroke: ${first} renders`);
    report.push(`4 keystrokes: ${total} renders`);

    // The thread is untouched by what is being typed, so nothing in it has
    // any reason to redraw.
    expect(total).toBe(0);
  });
});

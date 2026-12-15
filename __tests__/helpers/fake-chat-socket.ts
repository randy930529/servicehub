import type {
  ChatHandlersType,
  ConnectToConversationInput,
  SendResultType,
} from "@/features/chat/lib/chat-socket";

/**
 * Stand-in for `features/chat/lib/chat-socket`, so a screen test can drive
 * what "arrives" without a server.
 *
 * It lives in its own module rather than inside a `jest.mock` factory for two
 * reasons: the factory may not reference anything from the test's scope, and
 * a fake typed against the real module's exports is a fake that cannot drift
 * away from it silently.
 *
 * Wire it up with:
 *
 *     jest.mock("@/features/chat/lib/chat-socket", () =>
 *       require("../helpers/fake-chat-socket"),
 *     );
 */

/**
 * Short on purpose. The hook reads this from the module the double replaces,
 * so a test can watch the indicator expire in real time instead of freezing
 * the clock — and frozen timers are exactly what `waitFor` needs running.
 */
export const TYPING_TIMEOUT_MS = 50;

type FakeStateType = {
  /** The live handlers, for the test to push events into. */
  handlers: ChatHandlersType | null;
  /** What `send` resolves with. Set it per case. */
  sendResult: SendResultType;
  /** Bodies that reached `send`. */
  sent: string[];
  markReadCalls: number;
  typing: boolean[];
  /** Flip to false to stage "the phone has no signal". */
  connected: boolean;
};

export const fakeSocketState: FakeStateType = {
  handlers: null,
  sendResult: { ok: false, error: "no configurado", retryable: false },
  sent: [],
  markReadCalls: 0,
  typing: [],
  connected: true,
};

/** Back to a clean slate between cases. */
export function resetFakeSocket() {
  fakeSocketState.handlers = null;
  fakeSocketState.sendResult = {
    ok: false,
    error: "no configurado",
    retryable: false,
  };
  fakeSocketState.sent.length = 0;
  fakeSocketState.markReadCalls = 0;
  fakeSocketState.typing.length = 0;
  fakeSocketState.connected = true;
}

export function connectToConversation({ handlers }: ConnectToConversationInput) {
  fakeSocketState.handlers = handlers;

  // **Not synchronously.** The real client reports these once the room join
  // is acked, which is a network round trip after `connectToConversation`
  // returns — by which time the caller has stored the connection it is
  // holding. Firing them inline meant `onReady` ran while that reference was
  // still null, so the flush it is supposed to trigger silently did nothing
  // and no test could see it.
  queueMicrotask(() => {
    handlers.onStatus("online");
    handlers.onReady();
  });

  return {
    isConnected: () => fakeSocketState.connected,
    async send(body: string, clientId: string): Promise<SendResultType> {
      fakeSocketState.sent.push(body);

      const staged = fakeSocketState.sendResult;

      // The real server echoes the client id back; a double that forgets to
      // would make the local copy look like a different message and leave two
      // bubbles on screen.
      return staged.ok
        ? { ok: true, message: { ...staged.message, clientId } }
        : staged;
    },
    setTyping(isTyping: boolean) {
      fakeSocketState.typing.push(isTyping);
    },
    markRead() {
      fakeSocketState.markReadCalls += 1;
    },
    close() {
      // Only if these are still the live handlers. A socket closing must not
      // clear the registration of the one that replaced it — which is what a
      // deferred unmount does, and what made every test after the first few
      // see a connection that had never happened.
      if (fakeSocketState.handlers === handlers) {
        fakeSocketState.handlers = null;
      }
    },
  };
}

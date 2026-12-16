import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/shared/components/themed-text";
import { Radius, Spacing } from "@/shared/constants/theme";
import { useTheme } from "@/shared/hooks/use-theme";

import type { ChatMessage } from "../domain/types";
import { formatChatTime } from "../lib/format-chat-time";

function MessageBubbleComponent({
  message,
  isMine,
  now,
}: {
  message: ChatMessage;
  isMine: boolean;
  now: number;
}) {
  const theme = useTheme();

  return (
    <View
      style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : null]}
      testID={`message-${message.id}`}
    >
      <View
        style={[
          styles.bubble,
          {
            // `brandPressed` rather than `brand` for my own bubble: the
            // timestamp inside it is secondary text, and only the deeper blue
            // leaves room for a muted foreground that still clears AA.
            backgroundColor: isMine
              ? theme.brandPressed
              : theme.backgroundElement,
          },
        ]}
      >
        <ThemedText themeColor={isMine ? "onBrand" : "text"}>
          {message.body}
        </ThemedText>

        <View style={styles.bubbleMeta}>
          <ThemedText
            type="small"
            themeColor={isMine ? "onBrandMuted" : "textSecondary"}
          >
            {formatChatTime(message.createdAt, now)}
          </ThemedText>

          {/*
            Three states, one line, in the order they happen: on its way, on
            the server but unseen, seen. A message that is still queued must
            never look delivered — that is the whole point of showing this.
          */}
          {message.status === "pending" ? (
            <ThemedText
              type="small"
              themeColor={isMine ? "onBrandMuted" : "textSecondary"}
              testID={`message-pending-${message.id}`}
            >
              · Enviando…
            </ThemedText>
          ) : message.status === "failed" ? (
            <ThemedText
              type="small"
              themeColor={isMine ? "onBrandMuted" : "dangerText"}
              testID={`message-failed-${message.id}`}
            >
              · Sin enviar
            </ThemedText>
          ) : isMine && message.readByPeer ? (
            <ThemedText
              type="small"
              themeColor="onBrandMuted"
              testID={`message-read-${message.id}`}
            >
              · Visto
            </ThemedText>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/**
 * Memoized because a conversation is the longest list in the app, and the
 * composer that re-renders the screen sits directly above it.
 *
 * Measured on a 40-message thread: every character typed re-rendered every
 * mounted bubble. It lives in its own module rather than inside the screen so
 * that count can be measured from outside — see
 * `__tests__/performance/chat-renders.bench.test.tsx`.
 */
export const MessageBubble = memo(MessageBubbleComponent);

const styles = StyleSheet.create({
  bubbleRow: {
    alignItems: "flex-start",
    flexDirection: "row",
  },
  bubbleRowMine: {
    justifyContent: "flex-end",
  },
  bubble: {
    borderRadius: Radius.lg,
    maxWidth: "80%",
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  bubbleMeta: {
    alignItems: "center",
    flexDirection: "row",
    gap: 4,
  },
});

import { useRouter } from "expo-router";
import { memo, useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/shared/components/themed-text";
import { ThemedView } from "@/shared/components/themed-view";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import {
  BottomTabInset,
  MaxContentWidth,
  Radius,
  Spacing,
} from "@/shared/constants/theme";
import { useTheme } from "@/shared/hooks/use-theme";
import { ApiError } from "@/shared/lib/api-error";

import type { Conversation } from "../domain/types";
import { formatChatTime } from "../lib/format-chat-time";
import { useConversationsQuery } from "../queries/use-conversations-query";
import { Spinner } from "@/shared/components/ui/spinner";

function errorHint(error: unknown): string {
  if (error instanceof ApiError && error.kind === "network") {
    return "Revisa tu conexión e inténtalo de nuevo.";
  }
  return "Estamos teniendo problemas con el servidor. Inténtalo más tarde.";
}

function ConversationRowComponent({
  conversation,
  now,
  onPress,
}: {
  conversation: Conversation;
  /** Pinned by the screen: reading the clock during render is impure. */
  now: number;
  /**
   * Receives the conversation rather than closing over it, so the screen can
   * hold one stable handler for every row instead of one arrow per row per
   * render — which is what makes the `memo` below worth anything.
   */
  onPress: (conversation: Conversation) => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={() => onPress(conversation)}
      testID={`conversation-row-${conversation.id}`}
      accessibilityRole="button"
    >
      <Card>
        <View style={styles.rowHeader}>
          <ThemedText type="smallBold" numberOfLines={1} style={styles.rowName}>
            {conversation.peer.name}
          </ThemedText>

          <View style={styles.rowMeta}>
            <ThemedText type="small" themeColor="textSecondary">
              {formatChatTime(
                conversation.lastMessage?.createdAt ?? conversation.updatedAt,
                now,
              )}
            </ThemedText>
            {conversation.hasUnread ? (
              // A dot, not a number: the server derives this from the last
              // message and the read mark, with no per-conversation count.
              <View
                style={[styles.unreadDot, { backgroundColor: theme.brandAccent }]}
                testID={`conversation-unread-${conversation.id}`}
                // Colour alone is never the message: the row also says it.
                accessibilityLabel="Mensajes sin leer"
              />
            ) : null}
          </View>
        </View>

        <ThemedText
          type="small"
          themeColor={conversation.hasUnread ? "text" : "textSecondary"}
          numberOfLines={1}
        >
          {conversation.lastMessage?.body ?? "Sin mensajes todavía"}
        </ThemedText>
      </Card>
    </Pressable>
  );
}

/** The caller's conversations, most recently active first. */
/** A list row: memoized so a new message redraws one row, not the thread list. */
const ConversationRow = memo(ConversationRowComponent);

/** Stable across renders: it closes over nothing. */
const keyExtractor = (item: Conversation) => item.id;

export function ConversationsScreen() {
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const { data, isPending, isError, error, refetch, isFetching } =
    useConversationsQuery();

  /** One handler for the whole list; see `ConversationRow`'s memo. */
  const handleOpen = useCallback(
    (conversation: Conversation) => {
      router.push({
        pathname: "/chat",
        params: {
          peerId: conversation.peer.id,
          peerName: conversation.peer.name,
        },
      });
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item }: { item: Conversation }) => (
      <ConversationRow conversation={item} now={now} onPress={handleOpen} />
    ),
    [handleOpen, now],
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={["top"]} style={styles.safeArea}>
        <ThemedText type="title" style={styles.title}>
          Mensajes
        </ThemedText>

        {isPending ? (
          <View style={styles.centered} testID="conversations-loading">
            <Spinner />
          </View>
        ) : isError ? (
          <View style={styles.centered} testID="conversations-error">
            <ThemedText type="smallBold">
              No pudimos cargar tus mensajes
            </ThemedText>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.centeredText}
            >
              {errorHint(error)}
            </ThemedText>
            <Button
              label="Reintentar"
              variant="primary"
              size="md"
              loading={isFetching}
              testID="conversations-retry-button"
              onPress={() => refetch()}
            />
          </View>
        ) : (
          <FlatList
            testID="conversations-list"
            data={data}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            // The empty state lives *inside* the list rather than replacing
            // it. Rendered as a sibling it looked identical and left the
            // screen with no way to refresh — which is exactly the screen
            // most likely to be stale, since a first message arrives while
            // you are sitting on "no tienes mensajes".
            ListEmptyComponent={
              <View style={styles.centered} testID="conversations-empty">
                <ThemedText type="smallBold">
                  Todavía no tienes mensajes
                </ThemedText>
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  style={styles.centeredText}
                >
                  Escribe a un proveedor desde una de tus reservas.
                </ThemedText>
              </View>
            }
            contentContainerStyle={[
              styles.listContent,
              // Without this the empty list is zero-height, and a pull on
              // empty space is not a pull on the list.
              data.length === 0 && styles.listContentEmpty,
            ]}
            showsVerticalScrollIndicator={false}
            refreshing={isFetching}
            onRefresh={refetch}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    alignSelf: "center",
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    width: "100%",
  },
  title: {
    fontSize: 34,
    fontWeight: "700",
    paddingVertical: Spacing.three,
  },
  rowHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  rowName: {
    flexShrink: 1,
  },
  rowMeta: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.two,
  },
  unreadDot: {
    borderRadius: Radius.full,
    height: 10,
    width: 10,
  },
  centered: {
    alignItems: "center",
    flex: 1,
    gap: Spacing.two,
    justifyContent: "center",
  },
  centeredText: {
    marginBottom: Spacing.two,
    textAlign: "center",
  },
  listContent: {
    gap: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
});

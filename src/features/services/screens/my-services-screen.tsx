import { useRouter } from "expo-router";
import { memo, useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/shared/components/themed-text";
import { ThemedView } from "@/shared/components/themed-view";
import { Button } from "@/shared/components/ui/button";
import { MaxContentWidth, Spacing } from "@/shared/constants/theme";
import { ApiError } from "@/shared/lib/api-error";

import { ServiceCard } from "../components/service-card";
import type { Service } from "../domain/types";
import { useDeleteServiceMutation } from "../queries/use-service-mutations";
import { useServicesQuery } from "../queries/use-services-query";

/**
 * One row of the provider's catalog.
 *
 * Extracted from `renderItem` because the actions made it impossible to
 * memoize inline: the footer was a fresh JSX tree per row per render, so
 * pressing "Eliminar" on one service redrew every card on screen. Taking
 * `isDeleting` as a flag rather than the whole mutation keeps the redraw to
 * the row that is actually busy.
 */
function MyServiceRowComponent({
  service,
  isDeleting,
  onEdit,
  onDelete,
}: {
  service: Service;
  isDeleting: boolean;
  onEdit: (service: Service) => void;
  onDelete: (service: Service) => void;
}) {
  return (
    <ServiceCard
      service={service}
      footer={
        <View style={styles.actions}>
          <Button
            label="Editar"
            variant="outline"
            size="sm"
            testID={`edit-service-${service.id}`}
            onPress={() => onEdit(service)}
          />
          <Button
            label="Eliminar"
            variant="destructive"
            size="sm"
            testID={`delete-service-${service.id}`}
            loading={isDeleting}
            onPress={() => onDelete(service)}
          />
        </View>
      }
    />
  );
}

const MyServiceRow = memo(MyServiceRowComponent);

/** Stable across renders: it closes over nothing. */
const keyExtractor = (item: Service) => item.id;

/** The provider's own catalog: the entry point for editing and deleting. */
export function MyServicesScreen() {
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);

  const { data, isPending, isError, error, refetch, isFetching } =
    useServicesQuery({ mineOnly: true, sort: "recent" });
  const deleteMutation = useDeleteServiceMutation();

  // `mutateAsync` keeps its identity across renders; the mutation object does
  // not. Destructuring is what lets the callbacks below stay stable, and with
  // them the memoized rows.
  const { mutateAsync: deleteService } = deleteMutation;

  const remove = useCallback(
    async (service: Service) => {
      setNotice(null);
      try {
        await deleteService(service.id);
      } catch (deleteError) {
        setNotice(
          deleteError instanceof ApiError && deleteError.status === 401
            ? "Tu sesión expiró. Inicia sesión de nuevo."
            : "No pudimos eliminar el servicio. Inténtalo de nuevo.",
        );
      }
    },
    [deleteService],
  );

  const confirmRemove = useCallback(
    (service: Service) => {
      Alert.alert(
        "Eliminar servicio",
        `¿Seguro que quieres eliminar "${service.name}"? Esta acción no se puede deshacer.`,
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Eliminar",
            style: "destructive",
            onPress: () => void remove(service),
          },
        ],
      );
    },
    [remove],
  );

  const handleEdit = useCallback(
    (service: Service) => router.push(`/service-form?id=${service.id}`),
    [router],
  );

  const deletingId = deleteMutation.isPending ? deleteMutation.variables : null;

  const renderItem = useCallback(
    ({ item }: { item: Service }) => (
      <MyServiceRow
        service={item}
        isDeleting={deletingId === item.id}
        onEdit={handleEdit}
        onDelete={confirmRemove}
      />
    ),
    [confirmRemove, deletingId, handleEdit],
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={["top"]} style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText type="subtitle">Mis servicios</ThemedText>
          <Button
            label="Publicar"
            variant="primary"
            size="sm"
            testID="my-services-create-button"
            onPress={() => router.push("/service-form")}
          />
        </View>

        {notice ? (
          <ThemedText type="small" themeColor="dangerText" testID="my-services-notice">
            {notice}
          </ThemedText>
        ) : null}

        {isPending ? (
          <View style={styles.centered} testID="my-services-loading">
            <ActivityIndicator />
          </View>
        ) : isError ? (
          <View style={styles.centered} testID="my-services-error">
            <ThemedText type="smallBold">
              No pudimos cargar tus servicios
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {error instanceof ApiError && error.status === 401
                ? "Tu sesión expiró. Inicia sesión de nuevo."
                : "Inténtalo de nuevo en un momento."}
            </ThemedText>
            <Button
              label="Reintentar"
              variant="primary"
              size="md"
              testID="my-services-retry-button"
              loading={isFetching}
              onPress={() => refetch()}
            />
          </View>
        ) : data.items.length === 0 ? (
          <View style={styles.centered} testID="my-services-empty">
            <ThemedText type="smallBold">Aún no publicas nada</ThemedText>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.centeredText}
            >
              Publica tu primer servicio para que los clientes te encuentren.
            </ThemedText>
          </View>
        ) : (
          <FlatList
            testID="my-services-list"
            data={data.items}
            keyExtractor={keyExtractor}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshing={isFetching}
            onRefresh={refetch}
            renderItem={renderItem}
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
    flex: 1,
    width: "100%",
    maxWidth: MaxContentWidth,
    alignSelf: "center",
    paddingHorizontal: Spacing.four,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
  },
  centeredText: {
    textAlign: "center",
  },
  listContent: {
    gap: Spacing.three,
    paddingBottom: Spacing.five,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
});

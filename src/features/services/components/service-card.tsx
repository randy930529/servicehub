import { Image } from "expo-image";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { ThemedText } from "@/shared/components/themed-text";
import { Card } from "@/shared/components/ui/card";
import { Spacing } from "@/shared/constants/theme";
import { formatPriceMXN } from "@/shared/lib/format-price";
import type { Service } from "../domain/types";

/**
 * Formats a distance the way people say it: metres below a kilometre, one
 * decimal up to 10 km, whole kilometres beyond. "0.4 km" and "1.8 km" read as
 * precision the GPS does not actually have.
 */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

type ServiceCardProps = {
  service: Service;
  /**
   * Makes the whole card tappable (catalog detail, edit screen…).
   *
   * It receives the service rather than closing over it, so the caller can
   * hold **one** stable handler for the whole list. With a zero-argument
   * callback every row needs its own arrow, a new function identity on each
   * parent render, and `memo` below can never hold.
   */
  onPress?: (service: Service) => void;
  /** Rendered under the description — used by "mis servicios" for actions. */
  footer?: React.ReactNode;
};

function ServiceCardComponent({ service, onPress, footer }: ServiceCardProps) {
  const content = (
    <Card padding="none" testID={`service-card-${service.id}`}>
      {service.imageUrl ? (
        <Image
          // 4:3, the ratio the picker crops to, so the banner never letterboxes.
          style={styles.image}
          source={{ uri: service.imageUrl }}
          contentFit="cover"
          transition={150}
          testID={`service-card-image-${service.id}`}
        />
      ) : null}

      <View style={styles.body}>
        <View style={styles.row}>
          <ThemedText type="smallBold" style={styles.name}>
            {service.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {service.reviewCount > 0
              ? `★ ${service.ratingAverage.toFixed(1)} (${service.reviewCount})`
              : "Sin reseñas"}
          </ThemedText>
        </View>

        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.desc}
          numberOfLines={3}
        >
          {service.description}
        </ThemedText>

        <View style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary">
            {service.providerName}
            {service.distanceKm !== undefined
              ? ` · a ${formatDistance(service.distanceKm)}`
              : ""}
          </ThemedText>
          <ThemedText type="smallBold">
            Desde {formatPriceMXN(service.priceFromCents)}
          </ThemedText>
        </View>

        {footer}
      </View>
    </Card>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={() => onPress(service)}
      accessibilityRole="button"
      testID={`service-card-press-${service.id}`}
    >
      {content}
    </Pressable>
  );
}

/**
 * Memoized because this is a list row.
 *
 * Measured on the catalog with 30 services: one keystroke in the search box
 * re-rendered all 10 mounted rows, every time, while the query behind them was
 * still debounced and the data had not changed.
 *
 * `memo` alone does not achieve that — it only pays off while the props keep
 * their identity, which is why `onPress` takes the service and why the screens
 * hold their `renderItem` in a `useCallback`.
 */
export const ServiceCard = memo(ServiceCardComponent);

const styles = StyleSheet.create({
  image: {
    width: "100%",
    aspectRatio: 4 / 3,
  },
  body: {
    padding: Spacing.three,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Spacing.two,
  },
  name: {
    flexShrink: 1,
  },
  desc: {
    marginVertical: Spacing.two,
  },
});

import { ActivityIndicator, type ActivityIndicatorProps } from "react-native";

import { useTheme } from "@/shared/hooks/use-theme";

/**
 * The loading spinner, in the brand colour.
 *
 * It exists because `<ActivityIndicator color="#3c87f7" />` was written out by
 * hand in eight screens, which is eight places to miss when the blue changes.
 * The accent is the right token here rather than `brand`: nothing is written
 * on top of a spinner, so this is decoration and the identity colour is free
 * to be the identity colour.
 */
export function Spinner({ size = "large", ...rest }: ActivityIndicatorProps) {
  const theme = useTheme();

  return <ActivityIndicator size={size} color={theme.brandAccent} {...rest} />;
}

import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Bottom padding for scrolling lists, so the last card can scroll fully above
 * the Android navigation bar / iOS home indicator (the app draws edge-to-edge).
 * `extra` is the space wanted above the system bar.
 */
export default function useListBottomPadding(extra = 24) {
  const insets = useSafeAreaInsets();
  return (insets?.bottom || 0) + extra;
}

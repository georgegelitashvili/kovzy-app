import React, { useContext } from "react";
import {
  View,
  ScrollView,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { Text, Button } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LanguageContext } from "../Language";
import { translate } from "../products/productsUi";

// Kovzy brand: coral from the logo for accents, near-black (the wordmark) for actions.
export const signInColors = {
  coral: "#ff6b5e",
  coralText: "#c63f33",
  coralBg: "#fff0ee",
  ink: "#202124",
  muted: "#5f6368",
  grey: "#8d939b",
  border: "#d5d9df",
  track: "#eceef1",
  surface: "#f4f5f7",
  error: "#b42318",
  errorBg: "#fdecec",
  link: "#1c5d93",
  success: "#1e7a46",
};

const S = signInColors;
const SIGN_IN_STEPS = 3;

export const useSignInText = () => {
  const { dictionary } = useContext(LanguageContext);
  return (key, fallback, vars) => translate(dictionary, key, fallback, vars);
};

/**
 * Shared frame of the domain → branch → login steps: safe areas, keyboard,
 * an optional back button, the step bar, title and subtitle, scrolling
 * content and a primary action pinned to the bottom.
 */
export function SignInLayout({ step, onBack, topRight, header, title, subtitle, children, footer, banner }) {
  const insets = useSafeAreaInsets();
  const t = useSignInText();

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={t("signin.back", "Back")}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={S.ink} />
          </Pressable>
        ) : null}
        <View style={styles.steps}>
          <View style={styles.stepBar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: SIGN_IN_STEPS }, (_, i) => (
              <View key={i} style={[styles.stepSegment, i < step && styles.stepSegmentOn]} />
            ))}
          </View>
          <Text style={styles.stepText}>
            {t("signin.step", "Step {step} of {total}", { step, total: SIGN_IN_STEPS })}
          </Text>
        </View>
        {topRight}
      </View>

      {banner}

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {header}
        {!!title && <Text style={styles.title} accessibilityRole="header">{title}</Text>}
        {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        <View style={styles.body}>{children}</View>
      </ScrollView>

      {footer ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Labelled input with a leading icon, an optional trailing control, and hint or error text. */
export function SignInField({
  label,
  icon,
  error,
  invalid = false,
  hint,
  right,
  inputRef,
  ...inputProps
}) {
  const [focused, setFocused] = React.useState(false);
  const showError = Boolean(error) || invalid;
  const borderColor = showError ? S.error : focused ? S.ink : S.border;

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputRow, { borderColor, borderWidth: focused || showError ? 2 : 1 }]}>
        {!!icon && <MaterialCommunityIcons name={icon} size={20} color={showError ? S.error : S.muted} />}
        <TextInput
          ref={inputRef}
          style={styles.input}
          placeholderTextColor={S.grey}
          accessibilityLabel={label}
          {...inputProps}
          onFocus={(e) => { setFocused(true); inputProps.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); inputProps.onBlur?.(e); }}
        />
        {right}
      </View>
      {error ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** What was chosen in an earlier step (shop, branch), with a Change link back to it. */
export function ContextCard({ icon, title, subtitle, onChange, highlight = false }) {
  const t = useSignInText();
  return (
    <View style={styles.contextCard}>
      <View style={[styles.contextIcon, highlight && styles.contextIconHighlight]}>
        <MaterialCommunityIcons name={icon} size={20} color={highlight ? S.coralText : S.muted} />
      </View>
      <View style={styles.flexText}>
        <Text style={[styles.contextTitle, highlight && styles.contextTitleStrong]} numberOfLines={1}>{title}</Text>
        {!!subtitle && <Text style={styles.contextSubtitle} numberOfLines={1}>{subtitle}</Text>}
      </View>
      {onChange ? (
        <Pressable
          onPress={onChange}
          accessibilityRole="button"
          accessibilityLabel={`${t("signin.change", "Change")}: ${title}`}
          style={({ pressed }) => [styles.changeButton, pressed && styles.pressed]}
        >
          <Text style={styles.changeText}>{t("signin.change", "Change")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PrimaryButton({ children, icon = "arrow-right", ...props }) {
  return (
    <Button
      mode="contained"
      buttonColor={S.ink}
      textColor="#fff"
      style={styles.primary}
      contentStyle={styles.primaryContent}
      labelStyle={styles.primaryLabel}
      icon={icon ? ({ color }) => <MaterialCommunityIcons name={icon} size={20} color={color} /> : undefined}
      {...props}
    >
      {children}
    </Button>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#fff",
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 24,
    paddingBottom: 8,
  },
  backButton: {
    width: 44,
    height: 44,
    marginLeft: -12,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  steps: {
    flex: 1,
    gap: 6,
  },
  stepBar: {
    flexDirection: "row",
    gap: 6,
  },
  stepSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: S.track,
  },
  stepSegmentOn: {
    backgroundColor: S.coral,
  },
  stepText: {
    fontSize: 13,
    fontWeight: "600",
    color: S.muted,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 24,
  },
  title: {
    marginTop: 20,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    letterSpacing: -0.4,
    color: S.ink,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: S.muted,
  },
  body: {
    marginTop: 24,
    gap: 16,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 8,
    backgroundColor: "#fff",
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: S.ink,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 52,
    paddingLeft: 14,
    paddingRight: 4,
    borderRadius: 14,
    backgroundColor: "#fff",
  },
  input: {
    flex: 1,
    height: 48,
    fontSize: 16,
    fontWeight: "500",
    color: S.ink,
    paddingVertical: 0,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: S.muted,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    color: S.error,
    fontWeight: "500",
  },
  contextCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: 14,
    backgroundColor: S.surface,
  },
  contextIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  contextIconHighlight: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: S.coralBg,
  },
  flexText: {
    flex: 1,
    gap: 1,
  },
  contextTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: S.ink,
  },
  contextTitleStrong: {
    fontSize: 15,
    fontWeight: "700",
  },
  contextSubtitle: {
    fontSize: 13,
    color: S.muted,
  },
  changeButton: {
    minHeight: 44,
    paddingHorizontal: 10,
    justifyContent: "center",
  },
  changeText: {
    fontSize: 14,
    fontWeight: "700",
    color: S.link,
  },
  primary: {
    borderRadius: 16,
  },
  primaryContent: {
    height: 54,
    flexDirection: "row-reverse",
  },
  primaryLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.7,
  },
});

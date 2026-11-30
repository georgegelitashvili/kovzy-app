import React, { useState, useEffect, useContext, useRef } from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { AuthContext } from "../context/AuthProvider";
import { LanguageContext } from "../components/Language";
import { getBranchDisplayName } from "../hooks/useBranchToggle";
import {
  SignInLayout,
  SignInField,
  ContextCard,
  PrimaryButton,
  signInColors as S,
  useSignInText,
} from "../components/signin/SignInUi";

export const LoginScreen = ({ navigation }) => {
  const { login, loginError, isLoading, domain, branchName } = useContext(AuthContext);
  const [name, setName] = useState({ value: "", error: false });
  const [password, setPassword] = useState({ value: "", error: false });
  const [showPassword, setShowPassword] = useState(false);
  const { dictionary, userLanguage } = useContext(LanguageContext);
  const t = useSignInText();
  const passwordRef = useRef(null);

  const onLoginPressed = () => {
    const nameInvalid = !name.value.trim();
    const passwordInvalid = !password.value || password.value.length < 4;

    if (nameInvalid || passwordInvalid) {
      setName((prev) => ({ ...prev, error: nameInvalid }));
      setPassword((prev) => ({ ...prev, error: passwordInvalid }));
      return;
    }

    setName((prev) => ({ ...prev, error: false }));
    setPassword((prev) => ({ ...prev, error: false }));
    login(name.value, password.value);
  };

  useEffect(() => {
    if (!loginError || typeof loginError !== "object") return;

    if (loginError.clearUsername) {
      setName({ value: "", error: true });
      setPassword({ value: "", error: true });
    } else {
      setName((prev) => ({
        ...prev,
        error: Boolean(loginError.highlightUsername),
      }));
      setPassword((prev) => ({
        ...prev,
        error: Boolean(loginError.highlightPassword),
      }));
    }

  }, [loginError]);

  // The navigator can open straight on this screen, with nothing to go back to.
  const goToBranch = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate("Branch");
    }
  };

  const branchTitle = getBranchDisplayName(branchName, userLanguage);

  // A field-level message only for the checks this screen makes; a wrong
  // username or password is explained by the login error banner.
  const nameMessage = name.error && !name.value.trim()
    ? t("signin.usernameRequired", "Enter your username")
    : null;
  const passwordMessage = password.error && password.value.length < 4
    ? t("signin.passwordTooShort", "Password must be at least 4 characters")
    : null;

  return (
    <SignInLayout
      step={3}
      onBack={goToBranch}
      header={
        branchTitle || domain ? (
          <ContextCard
            icon="storefront-outline"
            title={branchTitle || domain}
            subtitle={branchTitle ? domain : null}
            onChange={goToBranch}
            highlight
          />
        ) : null
      }
      title={t("signin.loginTitle", "Sign in")}
      subtitle={t("signin.loginSubtitle", "Use your Kovzy admin account for this shop.")}
      footer={
        <PrimaryButton onPress={onLoginPressed} loading={isLoading} disabled={isLoading} icon={null}>
          {dictionary["login"] || "Sign in"}
        </PrimaryButton>
      }
    >
      <SignInField
        label={t("signin.username", "Username")}
        icon="account-outline"
        value={name.value}
        onChangeText={(text) => setName({ value: text, error: false })}
        error={nameMessage}
        invalid={name.error}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        blurOnSubmit={false}
      />
      <SignInField
        inputRef={passwordRef}
        label={t("signin.password", "Password")}
        icon="lock-outline"
        value={password.value}
        onChangeText={(text) => setPassword({ value: text, error: false })}
        error={passwordMessage}
        invalid={password.error}
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={onLoginPressed}
        right={
          <Pressable
            onPress={() => setShowPassword((prev) => !prev)}
            accessibilityRole="button"
            accessibilityState={{ selected: showPassword }}
            accessibilityLabel={showPassword
              ? t("signin.hidePassword", "Hide password")
              : t("signin.showPassword", "Show password")}
            style={({ pressed }) => [styles.eye, pressed && styles.pressed]}
          >
            <MaterialCommunityIcons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={S.muted} />
          </Pressable>
        }
      />

      <View style={styles.note}>
        <MaterialCommunityIcons name="shield-check-outline" size={18} color={S.success} />
        <Text style={styles.noteText}>
          {t("signin.staySignedIn", "You’ll stay signed in on this device until you log out.")}
        </Text>
      </View>
    </SignInLayout>
  );
};

const styles = StyleSheet.create({
  eye: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  noteText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: S.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});

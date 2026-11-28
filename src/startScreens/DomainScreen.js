import React, { useState, useEffect, useContext } from 'react';
import { View, Image, Pressable, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { AuthContext } from '../context/AuthProvider';
import { domainValidator } from '../helpers/domainValidator';
import { storeData, getData } from '../helpers/storage';
import { LanguageContext } from "../components/Language";
import { languageOptions, languageList } from "../components/languages";
import useErrorDisplay from "../hooks/useErrorDisplay";
import LanguageDropdown from "../components/generate/LanguageDropdown";
import {
  SignInLayout,
  SignInField,
  PrimaryButton,
  signInColors as S,
  useSignInText,
} from "../components/signin/SignInUi";

export const DomainScreen = ({ navigation }) => {
  const { domain, setDomain, readDomain, checkDomain, clearErrors } = useContext(AuthContext);
  const { dictionary, userLanguage, userLanguageChange } = useContext(LanguageContext);
  const t = useSignInText();
  const [inputDomain, setInputDomain] = useState({ value: domain || '', error: '' });
  const [isChecking, setIsChecking] = useState(false);
  const { setError, clearError, errorDisplay } = useErrorDisplay({ showInline: true });

  // Helper to read domain from storage
  const readData = async () => {
    try {
      const value = await getData("domain");
      setDomain(value);
    } catch (e) {
      console.log('Failed to fetch the input from storage');
    }
  };

  // Handler for domain check
  const onCheckPressed = async () => {
    clearError();
    clearErrors();

    const trimmedDomain = inputDomain.value.trim();

    if (!trimmedDomain) {
      setInputDomain((prev) => ({ ...prev, error: dictionary?.['errors.DOMAIN_REQUIRED'] || "Domain is required" }));
      return;
    }

    // domainValidator returns a string error or empty string
    const domainError = domainValidator(trimmedDomain);
    if (domainError && typeof domainError === 'string' && domainError.length > 0) {
      setInputDomain((prev) => ({ ...prev, error: domainError }));
      return;
    }

    // Validate domain exists in the backend system
    setIsChecking(true);
    try {
      const result = await checkDomain(trimmedDomain);

      if (!result.success) {
        const errorPayload = {
          type: result.error?.type || "WEBSITE_NOT_FOUND",
        };
        if (result.error?.message) {
          errorPayload.message = result.error.message;
        }
        setError(errorPayload);
        return;
      }

      // Domain is valid - save and navigate
      await storeData("domain", trimmedDomain);
      setDomain(trimmedDomain);
      await readDomain();
      navigation.navigate("Branch");
    } catch (err) {
      setError({
        type: "DOMAIN_CHECK_ERROR",
      });
    } finally {
      setIsChecking(false);
    }
  };

  useEffect(() => {
    setInputDomain({ value: domain || '', error: '' });
  }, [domain]);

  useEffect(() => {
    readData();
  }, []);

  const chooseLanguage = (value) => {
    if (value && value !== userLanguage) {
      userLanguageChange(value);
    }
  };

  const languageLabel = languageList[userLanguage] || userLanguage;
  const canContinue = inputDomain.value.trim() !== '' && !isChecking;

  return (
    <>
      <SignInLayout
        step={1}
        banner={errorDisplay ? <View style={styles.banner}>{errorDisplay}</View> : null}
        topRight={
          <LanguageDropdown languages={languageOptions} value={userLanguage} onSelect={chooseLanguage}>
            {({ open, openMenu }) => (
              <Pressable
                onPress={openMenu}
                accessibilityRole="button"
                accessibilityLabel={`${t("signin.language", "App language")}: ${languageLabel}`}
                accessibilityState={{ expanded: open }}
                style={({ pressed }) => [styles.languageButton, open && styles.languageButtonOpen, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="web" size={16} color={S.ink} />
                <Text style={styles.languageText}>{languageLabel}</Text>
                <MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={16} color={S.ink} />
              </Pressable>
            )}
          </LanguageDropdown>
        }
        header={
          <Image
            source={require('../assets/kovzy-02.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Kovzy"
          />
        }
        title={t("signin.domainTitle", "Connect your shop")}
        subtitle={t("signin.domainSubtitle", "Enter your Kovzy shop’s web address. Next you’ll pick a branch and sign in.")}
        footer={
          <PrimaryButton
            onPress={onCheckPressed}
            disabled={!canContinue}
            loading={isChecking}
          >
            {isChecking ? (dictionary?.['checking'] || 'Checking...') : t("signin.continue", "Continue")}
          </PrimaryButton>
        }
      >
        <SignInField
          label={t("signin.domainLabel", "Shop address")}
          icon="web"
          placeholder="myshop.kovzy.com"
          value={inputDomain.value}
          onChangeText={(text) => {
            clearError();
            clearErrors();
            setInputDomain({ value: text, error: '' });
          }}
          error={inputDomain.error}
          hint={t("signin.domainHint", "Without https:// — for example myshop.kovzy.com")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          textContentType="URL"
          autoComplete="off"
          returnKeyType="go"
          onSubmitEditing={onCheckPressed}
        />
      </SignInLayout>

    </>
  );
};

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: 16,
  },
  languageButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: S.border,
    marginLeft: 8,
  },
  languageButtonOpen: {
    borderColor: S.ink,
  },
  languageText: {
    fontSize: 13,
    fontWeight: "600",
    color: S.ink,
  },
  logo: {
    width: 150,
    height: 45,
    marginTop: 20,
  },
  pressed: {
    opacity: 0.7,
  },
});

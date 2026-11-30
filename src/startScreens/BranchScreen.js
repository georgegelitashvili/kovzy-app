import React, { useState, useEffect, useContext, useCallback, useMemo } from "react";
import { View, Pressable, TextInput, ActivityIndicator, StyleSheet } from "react-native";
import { Text } from "react-native-paper";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  SignInLayout,
  ContextCard,
  PrimaryButton,
  signInColors as S,
  useSignInText,
} from "../components/signin/SignInUi";
import { storeData, removeData } from "../helpers/storage";
import { domainValidator } from "../helpers/domainValidator";
import { AuthContext } from "../context/AuthProvider";
import axiosInstance from "../apiConfig/apiRequests";
import { LanguageContext } from "../components/Language";
import useErrorDisplay from "../hooks/useErrorDisplay";

export const BranchScreen = ({ navigation }) => {
  const { domain, branchid, setBranchid, readRestData, handleError } = useContext(AuthContext);
  const { dictionary, userLanguage } = useContext(LanguageContext);

  // Always call all hooks at the top level - NEVER conditionally
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState([]);
  const [selected, setSelected] = useState(branchid);
  const [isLoading, setIsLoading] = useState(true);
  const [options, setOptions] = useState({ url_branches: "" });
  const [shouldRedirectToDomain, setShouldRedirectToDomain] = useState(false);
  const [currentDomain, setCurrentDomain] = useState(domain); // Track current domain for change detection

  const { setError, clearError, errorDisplay } = useErrorDisplay({ showInline: true });
  const t = useSignInText();
  const [query, setQuery] = useState("");

  // Check if domain is invalid (but don't return early)

  // Handle domain redirection in useEffect instead of early return
  useEffect(() => {
    if (shouldRedirectToDomain) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'Domain' }],
      });
    }
  }, [shouldRedirectToDomain, navigation]);

  // Validate domain before using it for API calls
  const apiOptions = useCallback(() => {
    console.log('[BranchScreen] Setting API options for domain:', domain);
    if (domain && domainValidator(domain) === '') {
      const newUrl = `https://${domain}/api/v1/admin/branches`;
      console.log('[BranchScreen] Valid domain, setting URL to:', newUrl);
      setOptions(prevOptions => ({
        ...prevOptions,
        url_branches: newUrl,
      }));
    } else {
      console.log('[BranchScreen] Invalid or missing domain, clearing URL');
      setOptions(prevOptions => ({ ...prevOptions, url_branches: "" }));
    }
  }, [domain]);

  const showInvalidDomainError = useCallback(() => {
    const message = dictionary?.["errors.INVALID_DOMAIN"] || "Invalid domain entered. Please try again.";
    handleError({ message }, "INVALID_DOMAIN");
  }, [dictionary, handleError]);

  const branchApi = useCallback(async () => {
    try {
      // Double-check domain validity before making API call
      if (!domain || domainValidator(domain) !== '') {
        console.log('[BranchScreen] Invalid domain detected in branchApi:', domain);
        showInvalidDomainError();
        setIsLoading(false);
        setBranch([]);
        setBranches([]);
        // Clear domain from storage and trigger redirect
        await removeData("domain").catch(() => console.log('Failed to clear domain'));
        setShouldRedirectToDomain(true);
        return;
      }
      
      if (!options.url_branches) {
        console.log('[BranchScreen] No API URL configured yet, waiting...');
        setIsLoading(false);
        return; // Don't show error, just wait for URL to be set
      }

      setIsLoading(true);
      clearError();
      console.log('[BranchScreen] Making API call to:', options.url_branches);
      
      const response = await axiosInstance.post(options.url_branches);
      const data = response.data?.branches || [];

      console.log('[BranchScreen] API call successful, received branches:', data.length);
      setBranch(data);
      setBranches(data.map((item) => ({
        label: item.titles?.[userLanguage] || item.name || 'Branch',
        value: item.id,
        enabled: item.temp_close,
      })));
      
      // Reset redirect flag if we successfully got data
      setShouldRedirectToDomain(false);
    } catch (apiError) {
      console.error('[BranchScreen] API error:', apiError);
      
      // Enhanced error detection for invalid domains
      const errorMessage = apiError?.message?.toLowerCase() || '';
      const errorCode = apiError?.code;
      const errorType = apiError?.type;
      const statusCode = apiError?.response?.status;
      
      let isDomainError = false;
      if (
        errorCode === 'ERR_NETWORK' ||
        errorType === 'INVALID_DOMAIN' ||
        errorMessage.includes('network') ||
        errorMessage.includes('dns') ||
        errorMessage.includes('not found') ||
        errorMessage.includes('enotfound') ||
        statusCode === 502 ||
        statusCode === 503
      ) {
        isDomainError = true;
      }
      
      if (isDomainError) {
        console.log('[BranchScreen] Domain error detected, clearing and redirecting');
        showInvalidDomainError();
        try {
          await removeData("domain");
          setShouldRedirectToDomain(true);
        } catch (storageError) {
          console.error('Failed to clear domain:', storageError);
          setShouldRedirectToDomain(true);
        }
      } else {
        const msg = statusCode === 500 || statusCode === 404
          ? dictionary["errors.FETCH_BRANCH_ERROR"] || "Unable to fetch branch list."
          : dictionary["errors.GENERAL"] || "An error occurred. Please try again.";
        setError({ type: "FETCH_BRANCH_ERROR", message: msg });
      }
      
      setBranch([]);
      setBranches([]);
    } finally {
      setIsLoading(false);
    }
  }, [domain, options.url_branches, dictionary, userLanguage, showInvalidDomainError, clearError]);

  const onCheckPressed = () => {
    if (selected === null) {
      setError({ type: "VALIDATION_ERROR", message: t("signin.chooseBranchError", "Choose a branch to continue") });
      return;
    }
    navigation.navigate("Login");
  };

  // Main effect for domain changes - clear state and set up API options
  useEffect(() => {
    console.log('[BranchScreen] Domain changed from', currentDomain, 'to', domain);
    
    // Always clear previous state when domain changes (including from undefined to a value)
    if (currentDomain !== domain) {
      console.log('[BranchScreen] Domain change detected, clearing all state');
      setBranches([]);
      setBranch([]);
      setSelected(null);
      const domainWasCleared = Boolean(currentDomain) && !domain;
      if (!domainWasCleared) {
        clearError();
      }
      setShouldRedirectToDomain(false);
      setCurrentDomain(domain);
      
      // Clear any cached branch data from storage when domain changes
      if (currentDomain && currentDomain !== domain) {
        console.log('[BranchScreen] Clearing cached branch data due to domain change');
        removeData(["branches", "branch"]).catch(() => {
          console.log('[BranchScreen] Failed to clear cached branch data');
        });
      }
    }
    
    // Handle domain validation and API setup
    if (!domain) {
      console.log('[BranchScreen] No domain provided');
      setIsLoading(false);
      setOptions({ url_branches: "" });
      return;
    }
    
    if (domainValidator(domain) !== '') {
      console.log('[BranchScreen] Invalid domain format:', domain);
      showInvalidDomainError();
      setIsLoading(false);
      setOptions({ url_branches: "" });
      removeData("domain").then(() => {
        setShouldRedirectToDomain(true);
      }).catch(() => {
        setShouldRedirectToDomain(true);
      });
      return;
    }
    
    // Valid domain - set up API options
    console.log('[BranchScreen] Valid domain, setting up API');
    setIsLoading(true); // Start loading when valid domain is detected
    apiOptions();
  }, [domain, userLanguage, dictionary, clearError, apiOptions, currentDomain, showInvalidDomainError]);

  // Separate effect for API calls when URL is ready
  useEffect(() => {
    if (domain && domainValidator(domain) === '' && options.url_branches) {
      console.log('[BranchScreen] API URL ready, triggering branch fetch:', options.url_branches);
      branchApi();
    }
  }, [domain, options.url_branches, branchApi]);

  useEffect(() => {
    const saveSelection = async () => {
      if (selected === null) return;

      const item = branch.find((entry) => entry.id === selected);
      setBranchid(selected);
      await storeData("branch", selected);

      if (item) {
        await storeData("branches", item);
        await readRestData();
      }

    };

    saveSelection();
  }, [domain, selected, userLanguage, branch, setBranchid, readRestData]);

  // A shop with a single branch has nothing to choose.
  useEffect(() => {
    if (selected === null && branches.length === 1) {
      setSelected(branches[0].value);
    }
  }, [branches, selected]);

  // Search only helps on longer lists.
  const showSearch = branches.length > 6;
  const visibleBranches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!showSearch || !q) return branches;
    return branches.filter((item) => String(item.label).toLowerCase().includes(q));
  }, [branches, query, showSearch]);

  // The navigator can open straight on this screen, with nothing to go back to.
  const goToDomain = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate("Domain");
    }
  };

  const loading = isLoading || shouldRedirectToDomain;

  return (
    <SignInLayout
      step={2}
      onBack={goToDomain}
      banner={errorDisplay ? <View style={styles.banner}>{errorDisplay}</View> : null}
      header={domain ? <ContextCard icon="web" title={domain} onChange={goToDomain} /> : null}
      title={t("signin.branchTitle", "Choose your branch")}
      subtitle={t("signin.branchSubtitle", "Orders and products on this device will be for this branch.")}
      footer={
        <PrimaryButton onPress={onCheckPressed} disabled={loading || selected === null}>
          {t("signin.continue", "Continue")}
        </PrimaryButton>
      }
    >
      {loading ? (
        <ActivityIndicator size="large" color={S.ink} style={styles.loader} />
      ) : (
        <>
          {showSearch && (
            <View style={styles.search}>
              <MaterialCommunityIcons name="magnify" size={20} color={S.muted} />
              <TextInput
                style={styles.searchInput}
                placeholder={t("signin.searchBranches", "Search branches")}
                placeholderTextColor={S.grey}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={t("signin.searchBranches", "Search branches")}
              />
            </View>
          )}

          <View style={styles.list} accessibilityRole="radiogroup">
            {visibleBranches.map((item) => {
              const on = item.value === selected;
              return (
                <Pressable
                  key={String(item.value)}
                  onPress={() => {
                    setSelected(item.value);
                    clearError();
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={({ pressed }) => [styles.card, on && styles.cardOn, pressed && styles.pressed]}
                >
                  <View style={[styles.cardIcon, on && styles.cardIconOn]}>
                    <MaterialCommunityIcons name="storefront-outline" size={20} color={on ? S.coralText : S.muted} />
                  </View>
                  <Text style={[styles.cardLabel, on && styles.cardLabelOn]} numberOfLines={2}>{item.label}</Text>
                  <View style={[styles.radio, on && styles.radioOn]}>
                    {on && <View style={styles.radioDot} />}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {visibleBranches.length === 0 && (
            <Text style={styles.empty}>{t("signin.noBranches", "No branches found")}</Text>
          )}
        </>
      )}
    </SignInLayout>
  );
};

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: 16,
  },
  loader: {
    marginTop: 32,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 44,
    paddingLeft: 14,
    borderRadius: 12,
    backgroundColor: "#f1f3f5",
  },
  searchInput: {
    flex: 1,
    height: 44,
    fontSize: 15,
    color: S.ink,
    paddingVertical: 0,
  },
  list: {
    gap: 8,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e6e8eb",
    backgroundColor: "#fff",
  },
  cardOn: {
    borderWidth: 2,
    borderColor: S.ink,
    paddingHorizontal: 13,
    backgroundColor: "#fafafb",
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: S.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  cardIconOn: {
    backgroundColor: S.coralBg,
  },
  cardLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: S.ink,
  },
  cardLabelOn: {
    fontWeight: "700",
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: S.grey,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: {
    borderColor: S.ink,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: S.ink,
  },
  empty: {
    marginTop: 8,
    fontSize: 14,
    color: S.muted,
    textAlign: "center",
  },
  pressed: {
    opacity: 0.7,
  },
});

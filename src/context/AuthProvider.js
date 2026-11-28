import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { AppState, View, StyleSheet } from "react-native";
import axiosInstance, { setAuthToken } from "../apiConfig/apiRequests";
import * as SecureStore from "expo-secure-store";
import {
  storeData,
  getData,
  getSecureData,
  removeData,
} from "../helpers/storage";
import { useFetchLanguages } from "../components/UseFetchLanguages";
import { usableLanguages, pickLanguage } from "../helpers/languageSelection";
import { LanguageContext } from "../components/Language";
import useErrorDisplay from '../hooks/useErrorDisplay';
import AppUpdates from "../components/AppUpdates";
import eventEmitter from "../utils/EventEmitter";
import Loader from "../components/generate/loader";

export const AuthContext = createContext();
const AuthStateContext = createContext(null);
const AuthActionsContext = createContext(null);
const AuthSessionContext = createContext(null);

/** domain, user, branchid, branch name and status; nothing that changes per request. */
export const useAuthSession = () => {
  const context = useContext(AuthSessionContext);
  if (!context) {
    throw new Error('useAuthSession must be used within AuthProvider');
  }
  return context;
};

export const useAuthState = () => {
  const context = useContext(AuthStateContext);
  if (!context) {
    throw new Error('useAuthState must be used within AuthProvider');
  }
  return context;
};

export const useAuthActions = () => {
  const context = useContext(AuthActionsContext);
  if (!context) {
    throw new Error('useAuthActions must be used within AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ isConnected, children }) => {
  // ==== ყველა Hook აუცილებლად ერთ რიგში და კონდიციონალი ლოგიკის გარეშე ====  
  const [user, setUser] = useState(null);
  const [domain, setDomain] = useState(null);
  const [branchid, setBranchid] = useState(null);
  const [branchName, setBranchName] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState(null);
  const [branchEnabled, setBranchEnabled] = useState(false);
  const [deliveronEnabled, setDeliveronEnabled] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);

  const isMounted = useRef(true);
  const autoLoginAttempted = useRef(false);
  const logoutInFlight = useRef(false);

  // Any signed-in user ends the logged-out state set by logout().
  useEffect(() => {
    if (user) global.isLoggedOut = false;
  }, [user]);

  // ყველა Context Hook ერთდროულად
  const { setAvailableLanguages, userLanguageChange, dictionary } = useContext(LanguageContext);

  // Helper to build API URL for a specific domain (used for domain validation before setting domain state)
  const buildApiUrl = useCallback((domainValue, endpoint) => {
    try {
      const url = new URL(`https://${domainValue}`);
      return `${url.origin}/api/v1/admin/${endpoint}`;
    } catch {
      return null;
    }
  }, []);

  // apiUrls useMemo ადრე, რომ useFetchLanguages-სთვის მზად იყოს
  const apiUrls = useMemo(() => {
    if (!domain) return null;
    try {
      const url = new URL(`https://${domain}`);
      return {
        login: `${url.origin}/api/v1/admin/auth/login`,
        logout: `${url.origin}/api/v1/admin/auth/logout`,
        branchStatus: `${url.origin}/api/v1/admin/branchStatus`,
        deliveronStatus: `${url.origin}/api/v1/admin/deliveronStatus`,
        authUser: `${url.origin}/api/v1/admin/auth/authorized`,
        languages: `${url.origin}/api/v1/admin/languages`,
        checkDomain: `${url.origin}/api/v1/admin/checkDomain`,
      };
    } catch {
      return null;
    }
  }, [domain]);

  // Custom Hook-ები სტაბილური რიგით
  const { languages, source: languagesSource } = useFetchLanguages(apiUrls);
  const {
    error,
    setError,
    clearError,
    errorDisplay,
  } = useErrorDisplay({ showInline: true });

  const clearErrors = useCallback(() => {
    console.log('[AuthProvider] clearErrors called');
    setLoginError(null);
    clearError();
  }, [clearError]);

  // useEffect რომელიც ავტომატურად ასუფთავებს ერორებს - ამოვიღე რადგან persistent ერორებს ხელს უშლის

  const handleError = useCallback(
    (errorParam, type = "UNKNOWN", options = {}) => {
      const rawMessage = errorParam?.message;
      const errorMessage =
        typeof rawMessage === "string"
          ? rawMessage
          : rawMessage && typeof rawMessage === "object"
            ? Object.values(rawMessage).flat().filter((item) => typeof item === "string").join("\n")
            : dictionary?.["errors.UNKNOWN"] || "Unknown error";
      console.log(`[AuthProvider handleError] Calling setError with:`, { type, errorMessage, options });
      setError(type, errorMessage || dictionary?.["errors.UNKNOWN"] || "Unknown error", options);
      eventEmitter.emit("apiError", { type, message: errorMessage });
    },
    [dictionary, setError]
  );

  const deleteItem = useCallback(async (key) => {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch (err) {
      console.log("Error deleting secure storage:", err);
    }
  }, []);

  const cleanupAuth = useCallback(async () => {
    const itemsToDelete = ["token", "credentials", "user"];
    setAuthToken(null);
    await Promise.all(itemsToDelete.map(deleteItem));
    // The language keys live in AsyncStorage (storeData), not SecureStore, so
    // they have to be removed here or the next domain inherits them.
    await removeData(["domain", "branch", "branchNames", "branches", "rcml-lang", "rcml-lang-domain", "languages"]);
    autoLoginAttempted.current = false;
    setDomain(null);
    setBranchid(null);
    setBranchName(null);
    setUser(null);
    clearErrors();
  }, [clearErrors, deleteItem]);

  const readDomain = useCallback(async () => {
    try {
      const domainValue = await getData("domain");
      if (!domainValue || domainValue === "null" || domainValue === "undefined") return false;
      setDomain(domainValue);
      return true;
    } catch (error) {
      handleError(error, "READ_DOMAIN_ERROR");
      return false;
    }
  }, [handleError]);

  // Validate domain exists in the backend system before saving
  const checkDomain = useCallback(async (domainValue) => {
    try {
      const checkDomainUrl = buildApiUrl(domainValue, 'checkDomain');
      if (!checkDomainUrl) {
        return { success: false, error: { type: 'INVALID_DOMAIN', message: 'Invalid domain format' } };
      }

      const response = await axiosInstance.post(checkDomainUrl, { domain: domainValue });
      
      // Success response: { message: "Ok" }
      if (response?.data?.message === 'Ok') {
        return { success: true };
      }
      
      return { success: false, error: { type: 'DOMAIN_CHECK_ERROR', message: 'Unexpected response' } };
    } catch (error) {
      // Handle API error response: { error: { message, code, status } }
      const apiError = error.response?.data?.error;
      if (apiError) {
        return {
          success: false,
          error: {
            type: apiError.code || 'DOMAIN_CHECK_ERROR',
            message: apiError.message || dictionary?.['errors.WEBSITE_NOT_FOUND'] || 'Website not found',
            status: apiError.status
          }
        };
      }
      
      // Network/client errors: return type only so the UI localizes via LanguageContext.
      return {
        success: false,
        error: {
          type: error.type || 'DOMAIN_CHECK_ERROR',
        }
      };
    }
  }, [buildApiUrl, dictionary]);

  const resolveBranchById = useCallback(async (branchId, domainValue) => {
    const branchesUrl = buildApiUrl(domainValue, "branches");
    if (!branchesUrl || branchId == null) return null;

    try {
      const response = await axiosInstance.post(branchesUrl);
      const branches = response.data?.branches || [];
      return (
        branches.find(
          (branch) =>
            branch.id === branchId ||
            branch.id === Number(branchId) ||
            String(branch.id) === String(branchId)
        ) || null
      );
    } catch (error) {
      if (__DEV__) {
        console.log("[AuthProvider] Failed to resolve branch name:", error?.message);
      }
      return null;
    }
  }, [buildApiUrl]);

  const readRestData = useCallback(async () => {
    try {
      const branchValue = await getData("branches");
      if (branchValue?.id) {
        setBranchid(branchValue.id);
        setBranchName(branchValue);
        return;
      }

      const savedBranchId = await getData("branch");
      if (savedBranchId) {
        setBranchid(savedBranchId);

        const domainValue = domain || (await getData("domain"));
        if (domainValue) {
          const resolvedBranch = await resolveBranchById(savedBranchId, domainValue);
          if (resolvedBranch) {
            setBranchName(resolvedBranch);
            await storeData("branches", resolvedBranch);
          }
        }
        return;
      }

      setBranchid(null);
      setBranchName(null);
    } catch (error) {
      handleError(error, "READ_BRANCH_DATA_ERROR");
    }
  }, [domain, handleError, resolveBranchById]);

  useEffect(() => {
    if (!domain || !branchid || branchName) return;

    let cancelled = false;

    (async () => {
      const storedBranch = await getData("branches");
      if (storedBranch?.id && !cancelled) {
        setBranchName(storedBranch);
        return;
      }

      const resolvedBranch = await resolveBranchById(branchid, domain);
      if (resolvedBranch && !cancelled) {
        setBranchName(resolvedBranch);
        await storeData("branches", resolvedBranch);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [domain, branchid, branchName, resolveBranchById]);

  const login = useCallback(
    async (username, password) => {
      // Logging in again ends the logged-out state, so login errors are shown normally.
      global.isLoggedOut = false;
      clearErrors();
      setIsLoading(true);
      try {
        if (!apiUrls?.login) throw new Error("Login URL not set");
        const response = await axiosInstance.post(apiUrls.login, { username, password });
        const { token: authorized, user } = response.data;
        if (!authorized || !user) throw new Error(dictionary?.["errors.LOGIN_FAILED"] || "Login failed");
        const userResponse = { token: authorized, id: user.id, username: user.username };
        await Promise.all([
          SecureStore.setItemAsync("credentials", JSON.stringify({ username, password })),
          SecureStore.setItemAsync("token", JSON.stringify(authorized)),
          SecureStore.setItemAsync("user", JSON.stringify(userResponse)),
        ]);
        setAuthToken(authorized);
        if (isMounted.current) setUser(userResponse);
      } catch (error) {
        // Always show localized login messages; never surface raw English API text.
        const statusCode =
          error?.statusCode ||
          error?.originalError?.response?.status ||
          error?.response?.status;
        const payload = error?.data || error?.originalError?.response?.data || error?.response?.data;
        const validationErrors =
          payload?.error?.errors ||
          (payload?.error?.message && typeof payload.error.message === 'object'
            ? payload.error.message
            : null);

        const localizedLoginError =
          dictionary?.["errors.INVALID_CREDENTIALS"] ||
          dictionary?.["errors.LOGIN_ERROR"] ||
          "Login failed";

        // Only clear username when API says username itself is invalid (422 + username field).
        // Wrong password (401) must keep the username.
        const usernameInvalid =
          statusCode === 422 && Boolean(validationErrors?.username);

        setLoginError({
          clearUsername: usernameInvalid,
          highlightUsername: usernameInvalid,
          highlightPassword: true,
        });

        handleError({ message: localizedLoginError }, "LOGIN_ERROR", { persistent: true });
      } finally {
        setIsLoading(false);
      }
    },
    [apiUrls, dictionary, handleError, clearErrors]
  );

  const logout = useCallback(async () => {
    // A second tap while the first logout is running would send the same token
    // again; the server has already revoked it and answers 401.
    if (logoutInFlight.current) return;
    logoutInFlight.current = true;
    // Requests still in flight (order polling, badges) and this one may fail
    // once the token is gone; don't surface those errors.
    global.isLoggedOut = true;
    setIsLoading(true);
    try {
      if (apiUrls?.logout) await axiosInstance.post(apiUrls.logout);
    } catch (error) {
      // The local session is cleared either way. A 401 here only means the
      // server had already ended the session.
      if (__DEV__) {
        console.log("[Auth] Logout request failed; clearing the local session anyway", error?.type || error?.message);
      }
    } finally {
      await cleanupAuth();
      setIsLoading(false);
      logoutInFlight.current = false;
    }
  }, [apiUrls, cleanupAuth]);

  const fetchBranchStatus = useCallback(async () => {
    if (!domain || !branchid || !apiUrls?.branchStatus) return;

    try {
      const res = await axiosInstance.post(apiUrls.branchStatus, { branchid });
      // New API format: { data: boolean } where true = active (open), false = closed
      if (typeof res?.data?.data === "boolean") {
        const isActive = res.data.data; // true = active/open, false = closed
        setBranchEnabled(isActive);

        if (!isActive) {
          handleError(
            { message: dictionary?.["orders.branchDisabled"] || "Branch is temporarily closed" },
            "BRANCH_TEMPORARILY_CLOSED",
            { persistent: true }
          );
        }
      } else {
        handleError(
          new Error("Branch status response not in expected format"),
          "FETCH_BRANCH_STATUS_INVALID"
        );
      }
    } catch (error) {
      handleError(error, "FETCH_BRANCH_STATUS_ERROR");
    }
  }, [domain, branchid, apiUrls, handleError, dictionary]);

  const fetchDeliveronStatus = useCallback(async () => {
    if (!domain || !apiUrls?.deliveronStatus) return;
    try {
      const res = await axiosInstance.post(apiUrls.deliveronStatus);
      const deliveronData = res?.data?.data;
      setDeliveronEnabled(deliveronData?.status === 0);
    } catch (error) {
      handleError(error, "FETCH_DELIVERON_STATUS_ERROR");
    }
  }, [domain, apiUrls, handleError]);

  const fetchAllStatus = useCallback(async () => {
    await Promise.all([fetchBranchStatus(), fetchDeliveronStatus()]);
  }, [fetchBranchStatus, fetchDeliveronStatus]);

  // Restore the saved session. Tokens don't expire, so the saved one is reused
  // and checked with auth/authorized; logging in again (a new token on every
  // launch) only happens when the server rejects it.
  const loadUser = useCallback(async () => {
    setIsLoading(true);
    try {
      const [credentials, token, savedUser] = await Promise.all([
        getSecureData("credentials"),
        getSecureData("token"),
        getSecureData("user"),
      ]);
      if (!credentials || !token) return;

      if (savedUser?.token && apiUrls?.authUser) {
        setAuthToken(token);
        try {
          await axiosInstance.get(apiUrls.authUser);
          if (isMounted.current) setUser(savedUser);
          return;
        } catch (error) {
          const status = error?.statusCode || error?.originalError?.response?.status;
          if (status !== 401) {
            // Network or server trouble: keep the saved session; the order
            // screens retry on their own and the connection banner shows.
            if (isMounted.current) setUser(savedUser);
            return;
          }
        }
      }

      const { username, password } = credentials;
      await login(username, password);
    } catch (error) {
      handleError(error, "LOAD_USER_ERROR");
    } finally {
      setIsLoading(false);
    }
  }, [apiUrls, login, handleError]);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const appStateRef = useRef(appState);
  appStateRef.current = appState;

  useEffect(() => {
    if (!apiUrls?.deliveronStatus || !apiUrls?.branchStatus) return;

    fetchAllStatus();

    const handleAppStateChange = (nextAppState) => {
      const wasBackground = appStateRef.current.match(/inactive|background/);
      if (wasBackground && nextAppState === "active") {
        fetchAllStatus();
        if (!user && isConnected && apiUrls?.authUser) loadUser();
      }
      setAppState(nextAppState);
    };

    const subscription = AppState.addEventListener("change", handleAppStateChange);
    return () => subscription.remove();
    // Intentionally omit appState — including it re-fetched status on every state change and could snap switches back
  }, [apiUrls, isConnected, user, fetchAllStatus, loadUser]);

  useEffect(() => {
    if (!isConnected) {
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const hasDomain = await readDomain();
        if (hasDomain) await readRestData();
      } catch (error) {
        if (!cancelled) {
          handleError(error, "BOOTSTRAP_ERROR");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isConnected, readDomain, readRestData, handleError]);

  useEffect(() => {
    if (autoLoginAttempted.current || user || !apiUrls?.authUser || !isConnected) {
      return;
    }
    autoLoginAttempted.current = true;
    loadUser();
  }, [user, apiUrls?.authUser, isConnected, loadUser]);

  // Kept in refs so a language change (which recreates userLanguageChange)
  // doesn't re-run the domain language sync and undo the user's choice.
  const userLanguageChangeRef = useRef(userLanguageChange);
  userLanguageChangeRef.current = userLanguageChange;
  const setAvailableLanguagesRef = useRef(setAvailableLanguages);
  setAvailableLanguagesRef.current = setAvailableLanguages;

  // Pick the language for the current domain once its language list arrives:
  // keep the user's saved choice for the same domain, otherwise use the
  // domain's default.
  useEffect(() => {
    if (!apiUrls || !domain) return;
    // Only a list fetched for this domain; never the previous domain's list.
    if (languagesSource !== apiUrls.languages || languages.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        const list = usableLanguages(languages);
        const [savedLang, langDomain] = await Promise.all([
          getData("rcml-lang"),
          getData("rcml-lang-domain"),
        ]);
        if (cancelled) return;

        // Installs from before rcml-lang-domain existed saved only the
        // language. Logout clears it, so a saved language then belongs to
        // the current domain.
        const sameDomain = langDomain ? langDomain === domain : !!savedLang;
        const target = pickLanguage(list, savedLang, sameDomain);

        await storeData("rcml-lang", target);
        await storeData("rcml-lang-domain", domain);
        await storeData("languages", list);
        if (cancelled) return;

        setAvailableLanguagesRef.current(list);
        await userLanguageChangeRef.current(target);
      } catch (error) {
        handleError(error, "LANGUAGE_INIT_ERROR");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [languages, languagesSource, apiUrls, domain, handleError]);

  useEffect(() => {
    const listener = eventEmitter.addEventListener("sessionExpired", () => {
      cleanupAuth();
      handleError({ message: dictionary?.["errors.SESSION_EXPIRED"] }, "SESSION_EXPIRED", { persistent: true });
    });
    return () => eventEmitter.removeEventListener(listener);
  }, [cleanupAuth, handleError, dictionary]);

  const authState = useMemo(() => ({
    domain,
    user,
    loginError,
    error,
    isLoading,
    branchid,
    branchName,
    branchEnabled,
    deliveronEnabled,
    languages,
  }), [
    domain,
    user,
    loginError,
    error,
    isLoading,
    branchid,
    branchName,
    branchEnabled,
    deliveronEnabled,
    languages,
  ]);

  // The session alone, for screens that poll: errors and loading flags change
  // often and would re-render them for nothing.
  const authSession = useMemo(() => ({
    domain,
    user,
    branchid,
    branchName,
    branchEnabled,
    deliveronEnabled,
  }), [domain, user, branchid, branchName, branchEnabled, deliveronEnabled]);

  const authActions = useMemo(() => ({
    setDomain,
    setError,
    clearErrors,
    setIsLoading,
    setBranchid,
    setBranchEnabled,
    setDeliveronEnabled,
    login,
    logout,
    deleteItem,
    readDomain,
    readRestData,
    handleError,
    checkDomain,
  }), [
    login,
    logout,
    deleteItem,
    readDomain,
    readRestData,
    handleError,
    clearErrors,
    checkDomain,
  ]);

  const contextValue = useMemo(
    () => ({ ...authState, ...authActions }),
    [authState, authActions]
  );

  return (
    <AuthSessionContext.Provider value={authSession}>
    <AuthStateContext.Provider value={authState}>
      <AuthActionsContext.Provider value={authActions}>
        <AuthContext.Provider value={contextValue}>
          <AppUpdates
            showLogs={true}
            playStoreUrl="https://play.google.com/store/apps/details?id=com.kovzy.app"
            onError={(err) => handleError(err, "UPDATE_ERROR")}
          />

          <View style={styles.appRoot}>
            {children}
            {isLoading ? (
              <View style={styles.loadingOverlay} pointerEvents="auto">
                <Loader text={dictionary?.["loading"]} />
              </View>
            ) : null}
            {errorDisplay && error?.type !== "LOGIN_ERROR" ? (
              <View style={styles.errorOverlay} pointerEvents="box-none">
                {errorDisplay}
              </View>
            ) : null}
          </View>
        </AuthContext.Provider>
      </AuthActionsContext.Provider>
    </AuthStateContext.Provider>
    </AuthSessionContext.Provider>
  );
};

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 10001,
    elevation: 10001,
    backgroundColor: "rgba(255,255,255,0.72)",
    justifyContent: "center",
    alignItems: "center",
  },
  errorOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10000,
    elevation: 10000,
  },
});

import { useContext, useEffect, useRef } from "react";
import { LanguageContext } from "./Language";
import { Platform, Linking } from "react-native";
import * as Updates from "expo-updates";
import { appAlert } from "../utils/appAlert";

/**
 * Custom hook to handle in-app updates for Android
 */
const useInAppUpdates = ({
    showLogs = false,
    onUpdateAvailable,
    onError,
    playStoreUrl = "https://play.google.com/store/apps/details?id=com.kovzy.app"
} = {}) => {
    // Read at prompt time; a language change doesn't re-run the update check.
    const { dictionary: currentDictionary } = useContext(LanguageContext);
    const dictionaryRef = useRef(currentDictionary);
    dictionaryRef.current = currentDictionary;

    useEffect(() => {
        if (__DEV__ || !Updates.isEnabled) {
            showLogs && console.log("⏭ Skipping update check (dev mode or updates disabled)");
            return;
        }

        if (Platform.OS !== "android") {
            showLogs && console.log("⏭ Not Android, skipping update check");
            return;
        }

        (async () => {
            try {
                const timeout = new Promise(resolve =>
                    setTimeout(() => {
                        showLogs && console.log("⏱ Timeout reached, skipping update");
                        resolve({ isAvailable: false });
                    }, 5000)
                );

                const updateResult = await Promise.race([
                    Updates.checkForUpdateAsync(),
                    timeout
                ]);

                if (!updateResult?.isAvailable) {
                    showLogs && console.log("✅ No updates available");
                    return;
                }

                if (onUpdateAvailable) {
                    onUpdateAvailable();
                    return;
                }

                const dictionary = dictionaryRef.current;
                appAlert(
                    dictionary?.["update.title"] || "Update available",
                    dictionary?.["update.body"] || "A new version of the app is available. Would you like to update now?",
                    [
                        {
                            text: dictionary?.["update.now"] || "Update",
                            isPreferred: true,
                            onPress: () => {
                                try {
                                    Linking.openURL(playStoreUrl).catch(err => {
                                        showLogs && console.error("🔗 Failed to open Play Store", err);
                                        if (onError) onError(err);
                                    });
                                } catch (error) {
                                    showLogs && console.error("🔗 Linking error", error);
                                    if (onError) onError(error);
                                }
                            }
                        },
                        { text: dictionary?.["update.later"] || "Later", style: "cancel" }
                    ]
                );

            } catch (err) {
                showLogs && console.error("🔥 Unexpected update error", err);
                if (onError) onError(err);
            }
        })();
    }, [showLogs, onUpdateAvailable, onError, playStoreUrl]);
};

/**
 * AppUpdates Component
 */
export default function AppUpdates({
    showLogs = false,
    onUpdateAvailable,
    onError,
    playStoreUrl
}) {
    useInAppUpdates({ showLogs, onUpdateAvailable, onError, playStoreUrl });
    return null;
}

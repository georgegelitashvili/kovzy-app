import React, { useEffect, useRef } from 'react';
import { StyleSheet, Button, View, Text, Modal, StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Sentry from '@sentry/react-native';
import * as Updates from 'expo-updates';
import { useNetInfo } from '@react-native-community/netinfo';
import { useKeepAwake } from 'expo-keep-awake';

import Main from './src/Main';
import ErrorWrapper from './src/components/generate/ErrorWrapper';
import useErrorHandler from './src/hooks/useErrorHandler';
import eventEmitter from './src/utils/EventEmitter';
import { ToastManager } from './src/utils/NotificationManager';

// Release builds drop console.log/info/debug: the order screens poll all day
// and logging every request costs time on the JS thread. Warnings and errors
// stay (Sentry keeps them as breadcrumbs).
if (!__DEV__) {
  const noop = () => {};
  console.log = noop;
  console.info = noop;
  console.debug = noop;
}

// Sentry initialization. Updates.releaseChannel and Updates.manifest are gone
// in SDK 54, so every event was tagged "development" with no release.
Sentry.init({
  dsn: 'https://2ae499816c71fe2e649d2d50a9fe6f9c@o4506904411439104.ingest.us.sentry.io/4506904415764480',
  enabled: !__DEV__,
  environment: __DEV__ ? 'development' : (Updates.channel || 'production'),
});
// Release stays Sentry's default (the one source maps are uploaded for); the
// OTA update tells apart JS bundles running on the same native build.
Sentry.setTag('expo-update-id', Updates.updateId ?? 'embedded');
Sentry.setTag('expo-runtime-version', Updates.runtimeVersion ?? 'unknown');

// Error fallback component for crashes
const ErrorFallback = () => (
  <View style={styles.errorFallback}>
    <Text style={styles.errorFallbackText}>
      Oops! Something went wrong. Please try again later.
    </Text>
    <Button title="Reload App" onPress={() => Updates.reloadAsync()} />
  </View>
);

// Enhanced ErrorBoundary using Sentry
const ErrorBoundary = Sentry.withErrorBoundary(({ children }) => <>{children}</>, {
  fallback: <ErrorFallback />,
});

function App() {
  const netInfo = useNetInfo();
  // NetInfo reports null until its first check finishes; that is not offline.
  const isConnected = netInfo.isConnected !== false;
  const { setError, clearError, setApiError } = useErrorHandler();
  const errorHandlerRef = useRef({ setError, clearError, setApiError });

  // Keep the screen awake
  useKeepAwake();

  // Show network status toast only if it changes to disconnected
  useEffect(() => {
    if (netInfo.isConnected === false) {
      eventEmitter.emit('showToast', {
        type: 'failed',
        title: 'Connection Error',
        subtitle: 'Oops, Looks like your device is not connected to the internet'
      });
    }
  }, [netInfo.isConnected]);

  // OTA update checker — not supported in Expo Go or dev mode
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) {
      return;
    }

    const checkForUpdates = async () => {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (error) {
        console.error('Error checking for updates:', error);
        Sentry.captureException(error);
      }
    };

    checkForUpdates();
  }, []);

  // Handle app reloading
  const handleReload = async () => {
    try {
      await Updates.reloadAsync();
    } catch (error) {
      Sentry.captureException(error);
      console.error('Failed to reload app:', error);
    }
  };

  // Make error handler available globally
  useEffect(() => {
    global.errorHandler = errorHandlerRef.current;
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar
        backgroundColor="transparent"
        barStyle="dark-content"
        translucent
      />
      {/* Global toasts must live above Main/ErrorBoundary so App-level
          emitters (e.g. offline) and boundary fallbacks can still show them. */}
      <ToastManager />
      <ErrorBoundary>
        <ErrorWrapper>
          <Main isConnected={isConnected} />
        </ErrorWrapper>
      </ErrorBoundary>
      
      {!isConnected && (
        <Modal visible={true} transparent={true} animationType="fade">
          <View style={styles.modalContainer}>
            <Text style={styles.modalText}>Connection Error</Text>
            <Button title="Reload App" onPress={handleReload} />
          </View>
        </Modal>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalText: {
    color: '#fff',
    fontSize: 18,
    marginBottom: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorFallbackText: {
    fontSize: 18,
    marginBottom: 20,
    textAlign: 'center',
  }
});

export default Sentry.wrap(App);

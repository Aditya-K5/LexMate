import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore } from '../src/stores/auth.store';
import { useThemeStore } from '../src/stores/theme.store';
import { usePrefsStore } from '../src/stores/prefs.store';
import { syncEngine } from '../src/lib/sync-engine';
import { useTheme } from '../src/theme/useTheme';
import { AppDialogHost, installThemedAlert } from '../src/components/ui/AppDialog';
import {
  configureNotificationHandler,
  ensureNotificationPermissions,
  syncDeviceReminders,
} from '../src/utils/local-notifications';

configureNotificationHandler();
installThemedAlert();

export default function RootLayout() {
  const { colors, isDark } = useTheme();
  const router = useRouter();

  useEffect(() => {
    void Promise.all([
      useThemeStore.getState().initializeTheme(),
      usePrefsStore.getState().initializePrefs(),
      useAuthStore.getState().initializeAuth(),
    ]).then(() =>
      ensureNotificationPermissions().then(() => syncDeviceReminders()),
    );

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncEngine.syncNow();
        void syncDeviceReminders();
      }
    });

    const responseSub =
      Platform.OS !== 'web'
        ? Notifications.addNotificationResponseReceivedListener((response) => {
            const route = response.notification.request.content.data?.route;
            if (typeof route === 'string' && route.startsWith('/')) {
              router.push(route as never);
            }
          })
        : null;

    return () => {
      appStateSub.remove();
      responseSub?.remove();
    };
  }, [router]);

  return (
    <SafeAreaProvider style={{ backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <AppDialogHost />
    </SafeAreaProvider>
  );
}

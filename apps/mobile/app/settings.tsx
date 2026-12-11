import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  Share,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../src/theme/useTheme';
import { ScreenHeader } from '../src/components/ui/ScreenHeader';
import { StatusBadge } from '../src/components/ui/StatusBadge';
import { ActionSheetModal, ActionSheetOption } from '../src/components/ui/ActionSheetModal';
import { useAuthStore } from '../src/stores/auth.store';
import { ThemePreference } from '../src/stores/theme.store';
import { SecureStorage } from '../src/lib/secure-store';
import { localDb } from '../src/lib/local-storage';
import { syncEngine, SyncStatus } from '../src/lib/sync-engine';
import { formatFileSize } from '../src/services/documents.service';
import {
  ensureNotificationPermissions,
  sendTestReminderNotification,
  syncDeviceReminders,
} from '../src/utils/local-notifications';

const PREFS_KEY = 'kanoondeck_user_settings';

interface AppPreferences {
  language: string;
  currency: 'INR' | 'USD' | 'GBP';
  autoSync: boolean;
  hearingReminders: boolean;
}

const DEFAULT_PREFS: AppPreferences = {
  language: 'English (India)',
  currency: 'INR',
  autoSync: true,
  hearingReminders: true,
};

interface SettingRowProps {
  label: string;
  value?: string;
  rightElement?: React.ReactNode;
  onPress?: () => void;
  isLast?: boolean;
  disabled?: boolean;
}

const SettingRow: React.FC<SettingRowProps> = ({
  label,
  value,
  rightElement,
  onPress,
  isLast = false,
  disabled = false,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const content = (
    <View style={[styles.row, !isLast && styles.rowBorder, disabled && styles.rowDisabled]}>
      <Text style={[styles.rowLabel, disabled && styles.mutedLabel]}>{label}</Text>
      <View style={styles.rowRight}>
        {value ? (
          <Text style={styles.rowValue} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {rightElement}
        {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
      </View>
    </View>
  );

  if (!onPress || disabled) return content;

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
      {content}
    </TouchableOpacity>
  );
};

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, isDark, preference, setTheme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user, organization, isAuthenticated, isGuest, logout } = useAuthStore();
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFS);
  const [pickerSheet, setPickerSheet] = useState<{
    title: string;
    subtitle: string;
    options: ActionSheetOption[];
  } | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    isSyncing: false,
    isOnline: true,
    pendingCount: 0,
    currentChunk: 0,
    totalChunks: 0,
    syncedInSession: 0,
    totalInSession: 0,
    lastSyncedAt: null,
    lastError: null,
    storageStats: null,
  });

  useEffect(() => {
    void SecureStorage.getItem(PREFS_KEY).then((raw) => {
      if (!raw) return;
      try {
        setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<AppPreferences>) });
      } catch {
        // Ignore malformed preferences
      }
    });
    return syncEngine.subscribe(setSyncStatus);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void syncEngine.refreshStatus();
    }, []),
  );

  const updatePrefs = async (patch: Partial<AppPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    await SecureStorage.setItem(PREFS_KEY, JSON.stringify(next));
  };

  const handleSelectLanguage = () => {
    setPickerSheet({
      title: 'Select Language',
      subtitle: 'Choose preferred interface language',
      options: [
        { label: 'English (India)', onPress: () => void updatePrefs({ language: 'English (India)' }) },
        { label: 'English (US)', onPress: () => void updatePrefs({ language: 'English (US)' }) },
        { label: 'Hindi (हिन्दी)', onPress: () => void updatePrefs({ language: 'Hindi (हिन्दी)' }) },
      ],
    });
  };

  const handleSelectCurrency = () => {
    setPickerSheet({
      title: 'Default Currency',
      subtitle: 'Choose default billing currency',
      options: [
        { label: 'INR (₹)', onPress: () => void updatePrefs({ currency: 'INR' }) },
        { label: 'USD ($)', onPress: () => void updatePrefs({ currency: 'USD' }) },
        { label: 'GBP (£)', onPress: () => void updatePrefs({ currency: 'GBP' }) },
      ],
    });
  };

  const applyTheme = (next: ThemePreference) => {
    void setTheme(next);
  };

  const handleSelectTheme = () => {
    setPickerSheet({
      title: 'Appearance Theme',
      subtitle: 'Select Light, Dark, or follow system setting',
      options: [
        { label: 'Light ☀️', icon: 'sunny-outline', onPress: () => applyTheme('light') },
        { label: 'Dark 🌙', icon: 'moon-outline', onPress: () => applyTheme('dark') },
        { label: 'System Auto', icon: 'phone-portrait-outline', onPress: () => applyTheme('system') },
      ],
    });
  };

  const themeLabel =
    preference === 'system'
      ? isDark
        ? 'System (Dark 🌙)'
        : 'System (Light ☀️)'
      : isDark
        ? 'Dark 🌙'
        : 'Light ☀️';

  const handleSyncNow = async () => {
    if (!isAuthenticated) {
      Alert.alert(
        'Sign In Required to Sync',
        `${syncStatus.pendingCount} item${syncStatus.pendingCount === 1 ? '' : 's'} stored offline. Sign in or register to upload to cloud storage in chunks.`,
        [
          { text: 'Keep Offline', style: 'cancel' },
          { text: 'Sign In / Register', onPress: () => router.push('/(auth)/login') },
        ],
      );
      return;
    }

    const ok = await syncEngine.syncNow();
    if (ok) {
      Alert.alert('Sync Complete', 'All local records and documents are synchronized with cloud.');
    } else {
      Alert.alert('Sync Paused', syncStatus.lastError ?? 'Unable to reach server right now.');
    }
  };

  const handleOptimizeStorage = async () => {
    const after = await syncEngine.optimizeStorage();
    Alert.alert(
      'Local Storage Compacted',
      `Database Size: ${formatFileSize(after.storedBytes)} (${after.savedPercent}% smaller than raw JSON)\nDocument Cache: ${formatFileSize(after.docCacheBytes)}\nStored Records: ${after.entityCounts.clients} clients · ${after.entityCounts.cases} cases · ${after.entityCounts.hearings} hearings`,
    );
  };

  const handleExportSummary = async () => {
    try {
      const db = await localDb.load();
      const lines = [
        `KanoonDeck Practice Backup (${new Date().toLocaleDateString('en-IN')})`,
        `Practice: ${organization?.name ?? 'Local Mobile Practice'}`,
        `Clients: ${Object.keys(db.clients).length} | Cases: ${Object.keys(db.cases).length} | Hearings: ${Object.keys(db.hearings).length} | Tasks: ${Object.keys(db.tasks).length}`,
        '',
        'Active Matters:',
        ...Object.values(db.cases)
          .slice(0, 15)
          .map((c) => `- ${c.title} [${c.caseNumber}] (${c.court}, ${c.status})`),
      ];
      await Share.share({
        title: 'KanoonDeck Practice Backup',
        message: lines.join('\n'),
      });
    } catch (err) {
      Alert.alert('Export Failed', err instanceof Error ? err.message : 'Unable to export backup');
    }
  };

  const handleExtractData = async () => {
    try {
      const payload = await localDb.exportBackupPayload();
      const json = JSON.stringify(payload, null, 2);
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `kanoondeck-backup-${stamp}.json`;

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && typeof document !== 'undefined') {
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = fileName;
          link.click();
          URL.revokeObjectURL(url);
        }
        return;
      }

      const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
      if (!dir) {
        throw new Error('Local storage directory is unavailable.');
      }
      const fileUri = `${dir}${fileName}`;
      await FileSystem.writeAsStringAsync(fileUri, json, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/json',
          dialogTitle: 'Extract KanoonDeck Data Backup',
          UTI: 'public.json',
        });
      } else {
        Alert.alert('Backup Extracted', `Saved backup to:\n${fileUri}`);
      }
    } catch (err) {
      Alert.alert('Extract Failed', err instanceof Error ? err.message : 'Unable to extract data');
    }
  };

  const applyImportedJson = async (rawJson: string, mode: 'merge' | 'replace') => {
    try {
      const counts = await localDb.importBackupPayload(rawJson, mode);
      await syncEngine.refreshStatus();
      Alert.alert(
        'Data Imported',
        `Successfully restored (${mode === 'merge' ? 'merged' : 'replaced'}):\n` +
          `• ${counts.clients} clients\n` +
          `• ${counts.cases} cases\n` +
          `• ${counts.hearings} hearings\n` +
          `• ${counts.tasks} tasks\n` +
          `• ${counts.payments} payments\n` +
          `• ${counts.documents} documents`,
      );
    } catch (err) {
      Alert.alert('Import Failed', err instanceof Error ? err.message : 'Unable to import backup');
    }
  };

  const handleImportData = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]) {
        return;
      }

      const asset = picked.assets[0];
      let rawJson = '';
      if (Platform.OS === 'web') {
        const res = await fetch(asset.uri);
        rawJson = await res.text();
      } else {
        rawJson = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }

      Alert.alert(
        'Import Backup Data',
        `How would you like to import "${asset.name}"?`,
        [
          {
            text: 'Merge (Keep Existing)',
            onPress: () => void applyImportedJson(rawJson, 'merge'),
          },
          {
            text: 'Replace All Local Data',
            style: 'destructive',
            onPress: () => void applyImportedJson(rawJson, 'replace'),
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
    } catch (err) {
      Alert.alert('Import Failed', err instanceof Error ? err.message : 'Unable to read backup file');
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Cached cloud data will be cleared, while any unsynced offline changes remain safely stored locally.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/');
          },
        },
      ],
    );
  };

  const appName = Constants.expoConfig?.name ?? 'KanoonDeck';
  const appVersion = Constants.expoConfig?.version ?? '1.1.0';
  const stats = syncStatus.storageStats;
  const totalBytes = (stats?.storedBytes ?? 0) + (stats?.docCacheBytes ?? 0);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Settings" centeredTitle showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* General */}
          <Text style={styles.sectionTitle}>General</Text>
          <View style={styles.card}>
            <SettingRow
              label="Edit Profile & Photo"
              value={user?.name ?? (isGuest ? 'Offline Advocate' : 'Profile')}
              onPress={() => router.push('/profile/edit')}
            />
            <SettingRow
              label="Language"
              value={prefs.language}
              onPress={handleSelectLanguage}
            />
            <SettingRow
              label="Theme"
              value={themeLabel}
              onPress={handleSelectTheme}
            />
            <SettingRow
              label="Default Currency"
              value={prefs.currency}
              onPress={handleSelectCurrency}
              isLast
            />
          </View>

          {/* Practice & Sync */}
          <Text style={styles.sectionTitle}>Practice & Sync</Text>
          <View style={styles.card}>
            <SettingRow
              label="Auto Background Sync"
              rightElement={
                <Switch
                  value={prefs.autoSync}
                  onValueChange={(val) => void updatePrefs({ autoSync: val })}
                  trackColor={{ false: colors.border, true: isDark ? colors.blue : colors.primary }}
                  thumbColor={colors.textInverse}
                />
              }
            />
            <SettingRow
              label="Hearing & Deadline Reminders"
              rightElement={
                <Switch
                  value={prefs.hearingReminders}
                  onValueChange={(val) => {
                    void (async () => {
                      if (val) {
                        const granted = await ensureNotificationPermissions();
                        if (!granted) {
                          Alert.alert(
                            'Permission Required',
                            'Allow notification permissions in device settings to receive hearing and deadline alerts.',
                          );
                        }
                      }
                      await updatePrefs({ hearingReminders: val });
                      await syncDeviceReminders();
                    })();
                  }}
                  trackColor={{ false: colors.border, true: isDark ? colors.blue : colors.primary }}
                  thumbColor={colors.textInverse}
                />
              }
            />
            <SettingRow
              label="Send Test Reminder Alert"
              value="Notify"
              onPress={() => {
                void (async () => {
                  const ok = await sendTestReminderNotification();
                  if (!ok) {
                    Alert.alert(
                      'Notifications Blocked',
                      'Please enable notifications for KanoonDeck in device settings.',
                    );
                  } else {
                    Alert.alert('Scheduled', 'A test reminder notification will appear in 2 seconds.');
                  }
                })();
              }}
            />
            <SettingRow
              label="Cloud Sync Status"
              rightElement={
                syncStatus.isSyncing ? (
                  <StatusBadge label="SYNCING" variant="ONGOING" />
                ) : syncStatus.pendingCount > 0 ? (
                  <StatusBadge label={`${syncStatus.pendingCount} PENDING`} variant="ON HOLD" />
                ) : (
                  <StatusBadge label={isGuest ? 'LOCAL' : 'SYNCED'} variant={isGuest ? 'ON HOLD' : 'COMPLETED'} />
                )
              }
              onPress={() => void handleSyncNow()}
            />
            <SettingRow
              label="Local Storage Footprint"
              value={stats ? `${formatFileSize(totalBytes)} (-${stats.savedPercent}%)` : 'Optimize'}
              onPress={() => void handleOptimizeStorage()}
            />
            <SettingRow
              label="Extract Data (Full Backup)"
              value="JSON File"
              onPress={() => void handleExtractData()}
            />
            <SettingRow
              label="Import Data (Restore Backup)"
              value="Select File"
              onPress={() => void handleImportData()}
            />
            <SettingRow
              label="Export Practice Summary"
              value="Share"
              onPress={() => void handleExportSummary()}
              isLast
            />
          </View>

          {/* About */}
          <Text style={styles.sectionTitle}>About</Text>
          <View style={styles.card}>
            <SettingRow
              label="App Name"
              value={appName}
            />
            <SettingRow
              label="Version"
              value={appVersion}
            />
            <SettingRow
              label="Account"
              value={isGuest ? 'Guest (Offline)' : user?.email ?? 'Signed In'}
              isLast
            />
          </View>

          {/* Account Action (Log Out moved from More page) */}
          {isAuthenticated ? (
            <TouchableOpacity
              style={styles.logoutButton}
              onPress={handleLogout}
              activeOpacity={0.75}
            >
              <Ionicons name="log-out-outline" size={18} color={colors.red} />
              <Text style={styles.logoutText}>Log Out</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.signInButton}
              onPress={() => router.push('/(auth)/login')}
              activeOpacity={0.75}
            >
              <Ionicons name="log-in-outline" size={18} color={colors.primary} />
              <Text style={styles.signInText}>Sign In / Register to Sync</Text>
            </TouchableOpacity>
          )}
        </ScrollView>

        <ActionSheetModal
          visible={Boolean(pickerSheet)}
          title={pickerSheet?.title ?? ''}
          subtitle={pickerSheet?.subtitle}
          options={pickerSheet?.options ?? []}
          onClose={() => setPickerSheet(null)}
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  scrollContent: {
    paddingBottom: SPACING.xxxl,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600' as const,
    color: COLORS.textSecondary,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden' as const,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  rowDisabled: {
    opacity: 0.55,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '500' as const,
    color: COLORS.textPrimary,
    flexShrink: 1,
    marginRight: SPACING.sm,
  },
  mutedLabel: {
    color: COLORS.textSecondary,
  },
  rowRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    flexShrink: 1,
    maxWidth: '52%' as const,
  },
  rowValue: {
    fontSize: 14,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  logoutButton: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.redLight,
    paddingVertical: SPACING.md,
    gap: SPACING.xs,
    marginTop: SPACING.xl,
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '600' as const,
    color: COLORS.red,
  },
  signInButton: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.blue,
    paddingVertical: SPACING.md,
    gap: SPACING.xs,
    marginTop: SPACING.xl,
  },
  signInText: {
    fontSize: 15,
    fontWeight: '600' as const,
    color: COLORS.primary,
  },
});

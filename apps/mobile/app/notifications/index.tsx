import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { FilterPills } from '../../src/components/ui/FilterPills';
import { AppButton } from '../../src/components/ui/AppButton';
import {
  NotificationItem,
  notificationsService,
  NotificationType,
} from '../../src/services/notifications.service';
import { formatCaseDate } from '../../src/services/cases.service';

const NOTIFICATION_FILTERS = ['All', 'Unread'] as const;

const getNotificationMeta = (
  type: NotificationType,
  colors: ThemeColors,
): { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string } => {
  switch (type) {
    case 'HEARING_REMINDER':
      return { icon: 'calendar-outline', color: colors.blue, bg: colors.blueLight };
    case 'TASK_DUE':
      return { icon: 'checkbox-outline', color: colors.amberDark, bg: colors.amberLight };
    case 'PAYMENT_DUE':
      return { icon: 'card-outline', color: colors.red, bg: colors.redLight };
    case 'CASE_ACTIVITY':
      return { icon: 'briefcase-outline', color: colors.greenDark, bg: colors.greenLight };
    case 'SYSTEM':
    default:
      return { icon: 'notifications-outline', color: colors.primary, bg: colors.surfaceSubtle };
  }
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [filter, setFilter] = useState<string>('All');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial') setIsLoading(true);
      setError(null);

      try {
        await notificationsService.sync().catch(() => null);
        const res = await notificationsService.list({
          unreadOnly: filter === 'Unread' ? true : undefined,
          limit: 50,
        });
        setItems(res.data ?? []);
        setUnreadCount(res.meta?.unreadCount ?? 0);
      } catch (err) {
        setItems([]);
        setError(err instanceof Error ? err.message : 'Unable to load notifications');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [filter],
  );

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
    }, [loadNotifications]),
  );

  const handleMarkAllRead = async () => {
    try {
      await notificationsService.markAllAsRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not update notifications');
    }
  };

  const handlePressItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(c - 1, 0));
      void notificationsService.markAsRead(item.id).catch(() => null);
    }

    if (item.entityType === 'Hearing' && item.entityId) {
      router.push(`/calendar/${item.entityId}`);
    } else if (item.entityType === 'Task' && item.entityId) {
      router.push(`/tasks/edit?id=${item.entityId}`);
    } else if (item.entityType === 'Payment' && item.entityId) {
      router.push(`/payments/edit?id=${item.entityId}`);
    } else if (item.entityType === 'Case' && item.entityId) {
      router.push(`/cases/${item.entityId}`);
    }
  };

  const handleDismiss = async (id: string) => {
    try {
      await notificationsService.remove(id);
      setItems((prev) => prev.filter((n) => n.id !== id));
    } catch {
      // Ignore dismiss failure
    }
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateText}>Checking reminders…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load notifications</Text>
          <Text style={styles.stateText}>{error}</Text>
          <AppButton
            title="Retry"
            onPress={() => void loadNotifications()}
            variant="secondary"
            style={styles.retryBtn}
          />
        </View>
      );
    }

    if (items.length === 0) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="notifications-off-outline" size={40} color={colors.textMuted} />
          <Text style={styles.stateTitle}>You're all caught up</Text>
          <Text style={styles.stateText}>
            Hearing alerts, task deadlines, and payment reminders will appear here.
          </Text>
        </View>
      );
    }

    return items.map((item) => {
      const meta = getNotificationMeta(item.type, colors);
      return (
        <TouchableOpacity
          key={item.id}
          style={[styles.card, !item.isRead && styles.unreadCard]}
          onPress={() => void handlePressItem(item)}
          activeOpacity={0.7}
        >
          <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon} size={20} color={meta.color} />
          </View>
          <View style={styles.cardBody}>
            <View style={styles.titleRow}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.title}
              </Text>
              {!item.isRead && <View style={styles.unreadDot} />}
            </View>
            <Text style={styles.cardText} numberOfLines={2}>
              {item.body}
            </Text>
            <Text style={styles.cardDate}>{formatCaseDate(item.createdAt)}</Text>
          </View>
          <TouchableOpacity
            onPress={() => void handleDismiss(item.id)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </TouchableOpacity>
      );
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader
          title="Notifications"
          centeredTitle
          showBack
          rightAction={
            unreadCount > 0 ? (
              <TouchableOpacity onPress={() => void handleMarkAllRead()}>
                <Text style={styles.markAllText}>Read All</Text>
              </TouchableOpacity>
            ) : undefined
          }
        />

        <FilterPills
          options={NOTIFICATION_FILTERS}
          selected={filter}
          onSelect={setFilter}
        />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                void loadNotifications('refresh');
              }}
              tintColor={colors.primary}
            />
          }
        >
          {renderBody()}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  markAllText: { fontSize: 13, fontWeight: '700' as const, color: COLORS.blue },
  listContent: { paddingVertical: SPACING.xs, paddingBottom: SPACING.xxl, flexGrow: 1 },
  card: {
    flexDirection: 'row' as const,
    alignItems: 'flex-start' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: SPACING.md,
  },
  unreadCard: {
    borderColor: COLORS.blue,
    backgroundColor: COLORS.surface,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  cardBody: { flex: 1 },
  titleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, marginBottom: 2 },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '700' as const, color: COLORS.textPrimary },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.blue },
  cardText: { fontSize: 12, color: COLORS.textSecondary, lineHeight: 17, marginBottom: 4 },
  cardDate: { fontSize: 11, color: COLORS.textMuted },
  stateContainer: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: SPACING.xxxl * 2,
    gap: SPACING.sm,
  },
  stateTitle: { fontSize: 16, fontWeight: '700' as const, color: COLORS.textPrimary },
  stateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  retryBtn: { marginTop: SPACING.sm, minWidth: 120 },
});

import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { SearchBar } from '../../src/components/ui/SearchBar';
import { StatCard } from '../../src/components/ui/StatCard';
import { ScheduleCard } from '../../src/components/ui/ScheduleCard';
import { useAuthStore } from '../../src/stores/auth.store';
import { translate, usePrefsStore } from '../../src/stores/prefs.store';
import {
  formatHearingTime,
  HearingItem,
  hearingsService,
  HEARING_STATUS_LABELS,
  hearingStatusVariant,
} from '../../src/services/hearings.service';
import { TaskItem, tasksService } from '../../src/services/tasks.service';
import { notificationsService } from '../../src/services/notifications.service';
import { formatCaseDate } from '../../src/services/cases.service';

export default function DashboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user } = useAuthStore();
  const language = usePrefsStore((s) => s.language);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [stats, setStats] = useState({
    hearings: 0,
    deadlines: 0,
    tasks: 0,
  });
  const [unreadCount, setUnreadCount] = useState(0);
  const [todayHearings, setTodayHearings] = useState<HearingItem[]>([]);
  const [upcomingTasks, setUpcomingTasks] = useState<TaskItem[]>([]);

  const fetchDashboardData = useCallback(async () => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    const todayStart = new Date(`${todayIso}T00:00:00.000Z`);
    const inSevenDays = new Date(todayStart.getTime() + 7 * 24 * 60 * 60 * 1000);

    try {
      const [calendarRes, tasksRes, unreadRes] = await Promise.all([
        hearingsService
          .calendar({ fromDate: todayStart.toISOString(), toDate: inSevenDays.toISOString() })
          .catch(() => null),
        tasksService.list({ limit: 50 }).catch(() => null),
        notificationsService
          .sync()
          .catch(() => null)
          .then(() => notificationsService.unreadCount().catch(() => null)),
      ]);

      const hearings = calendarRes?.hearings ?? [];
      const allTasks = tasksRes?.data ?? [];
      const openTasks = allTasks.filter(
        (t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS',
      );
      const dueTasks = openTasks.filter((t) => Boolean(t.dueDate));

      setTodayHearings(
        hearings.filter((h) => h.date.slice(0, 10) === todayIso).slice(0, 3),
      );
      setUpcomingTasks(dueTasks.slice(0, 3));

      setStats({
        hearings: hearings.length,
        deadlines: dueTasks.length,
        tasks: openTasks.length,
      });

      if (unreadRes) {
        setUnreadCount(unreadRes.unreadCount ?? 0);
      }
    } catch {
      // Keep current state when offline
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void fetchDashboardData();
    }, [fetchDashboardData]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDashboardData();
    setRefreshing(false);
  };

  const getInitials = (name?: string) => {
    if (!name) return 'AS';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return (parts[0]?.slice(0, 2) || 'AS').toUpperCase();
  };

  const displayName = user?.name || 'Advocate';
  const initials = getInitials(user?.name);
  const query = searchQuery.trim().toLowerCase();

  const visibleHearings = query
    ? todayHearings.filter(
        (h) =>
          h.title.toLowerCase().includes(query) ||
          h.case.title.toLowerCase().includes(query) ||
          h.court.toLowerCase().includes(query),
      )
    : todayHearings;

  const visibleTasks = query
    ? upcomingTasks.filter(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          (t.case?.title ?? '').toLowerCase().includes(query),
      )
    : upcomingTasks;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.profileRow}>
            <AvatarCircle initials={initials} imageUri={user?.avatarUrl} size={44} />
            <Text style={styles.userNameText} numberOfLines={1}>
              {displayName}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.bellButton}
            onPress={() => router.push('/notifications')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="notifications-outline" size={20} color={colors.textPrimary} />
            {unreadCount > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <SearchBar
          placeholder={translate(language, 'searchSchedule')}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
        />

        {/* 3 Stat Cards Row */}
        <View style={styles.statsRow}>
          <StatCard
            value={stats.hearings}
            label={translate(language, 'hearings')}
            color={colors.blue}
            onPress={() => router.push('/(tabs)/calendar')}
          />
          <StatCard
            value={stats.deadlines}
            label={translate(language, 'deadlines')}
            color={colors.red}
            onPress={() => router.push('/tasks')}
          />
          <StatCard
            value={stats.tasks}
            label={translate(language, 'tasks')}
            color={colors.green}
            onPress={() => router.push('/tasks')}
          />
        </View>

        {/* Today's Schedule Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>{translate(language, 'todaysSchedule')}</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/calendar')}>
            <Text style={styles.viewAllText}>{translate(language, 'viewAll')}</Text>
          </TouchableOpacity>
        </View>

        {visibleHearings.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyCard}
            onPress={() => (query ? setSearchQuery('') : router.push('/calendar/new'))}
            activeOpacity={0.7}
          >
            <Text style={styles.emptyText}>
              {query
                ? `No hearings matching "${searchQuery.trim()}". Tap to clear search.`
                : 'No hearings scheduled today. Tap to schedule one.'}
            </Text>
          </TouchableOpacity>
        ) : (
          visibleHearings.map((hearing) => (
            <ScheduleCard
              key={hearing.id}
              title={hearing.title}
              subtitle={`${formatHearingTime(hearing.date)} · ${hearing.court}${
                hearing.courtroom ? `, ${hearing.courtroom}` : ''
              }`}
              badgeLabel={HEARING_STATUS_LABELS[hearing.status]}
              badgeVariant={hearingStatusVariant(hearing.status)}
              accentColor={colors.blue}
              onPress={() => router.push(`/calendar/${hearing.id}`)}
            />
          ))
        )}

        {/* Upcoming Deadlines Section */}
        <View style={[styles.sectionHeaderRow, { marginTop: SPACING.lg }]}>
          <Text style={styles.sectionTitle}>{translate(language, 'upcomingDeadlines')}</Text>
          <TouchableOpacity onPress={() => router.push('/tasks')}>
            <Text style={styles.viewAllText}>{translate(language, 'viewAll')}</Text>
          </TouchableOpacity>
        </View>

        {visibleTasks.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyCard}
            onPress={() => (query ? setSearchQuery('') : router.push('/tasks/new'))}
            activeOpacity={0.7}
          >
            <Text style={styles.emptyText}>
              {query
                ? `No tasks matching "${searchQuery.trim()}". Tap to clear search.`
                : 'No upcoming task deadlines. Tap to add a task.'}
            </Text>
          </TouchableOpacity>
        ) : (
          visibleTasks.map((task) => (
            <TouchableOpacity
              key={task.id}
              style={styles.deadlinesCard}
              onPress={() => router.push(`/tasks/edit?id=${task.id}`)}
              activeOpacity={0.7}
            >
              <View style={styles.deadlineLeft}>
                <View style={styles.redDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.deadlineTitle} numberOfLines={1}>
                    {task.title}
                  </Text>
                  <Text style={styles.deadlineSubtitle} numberOfLines={1}>
                    {task.case?.title ?? 'Practice Task'}
                  </Text>
                </View>
              </View>
              <Text style={styles.todayTag}>
                {task.dueDate ? formatCaseDate(task.dueDate) : 'Due'}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xxl,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: SPACING.sm,
  },
  profileRow: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.md,
    marginRight: SPACING.sm,
  },
  userNameText: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    includeFontPadding: false,
  },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  unreadBadge: {
    position: 'absolute' as const,
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.red,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 3,
  },
  unreadBadgeText: { fontSize: 9, fontWeight: '800' as const, color: COLORS.textInverse },
  statsRow: { flexDirection: 'row' as const, gap: SPACING.sm, marginVertical: SPACING.md },
  sectionHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginTop: SPACING.md,
    marginBottom: SPACING.md,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' as const, color: COLORS.textPrimary },
  viewAllText: { fontSize: 13, fontWeight: '600' as const, color: COLORS.blue },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  emptyText: { fontSize: 13, color: COLORS.textSecondary },
  deadlinesCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  deadlineLeft: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md, flex: 1 },
  redDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.red },
  deadlineTitle: { fontSize: 14, fontWeight: '700' as const, color: COLORS.textPrimary, marginBottom: 2 },
  deadlineSubtitle: { fontSize: 12, color: COLORS.textSecondary },
  todayTag: { fontSize: 12, fontWeight: '700' as const, color: COLORS.red },
});

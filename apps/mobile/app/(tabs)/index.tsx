import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../src/theme/tokens';
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { SearchBar } from '../../src/components/ui/SearchBar';
import { StatCard } from '../../src/components/ui/StatCard';
import { ScheduleCard } from '../../src/components/ui/ScheduleCard';
import { useAuthStore } from '../../src/stores/auth.store';
import {
  formatHearingTime,
  HearingItem,
  hearingsService,
  HEARING_STATUS_LABELS,
  hearingStatusVariant,
} from '../../src/services/hearings.service';
import { TaskItem, tasksService } from '../../src/services/tasks.service';
import { paymentsService } from '../../src/services/payments.service';
import { notificationsService } from '../../src/services/notifications.service';
import { formatCaseDate } from '../../src/services/cases.service';

const formatCompactAmount = (amount: number): string => {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${Math.round(amount / 1000)}k`;
  return `₹${Math.round(amount)}`;
};

export default function DashboardScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [stats, setStats] = useState({
    hearings: 0,
    deadlines: 0,
    tasks: 0,
    pendingAmount: '₹0',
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
      const [calendarRes, tasksRes, paymentsRes, unreadRes] = await Promise.all([
        hearingsService
          .calendar({ fromDate: todayStart.toISOString(), toDate: inSevenDays.toISOString() })
          .catch(() => null),
        tasksService.list({ limit: 50 }).catch(() => null),
        paymentsService.list({ limit: 5 }).catch(() => null),
        notificationsService.unreadCount().catch(() => null),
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
        pendingAmount: formatCompactAmount(paymentsRes?.summary?.totalPending ?? 0),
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
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.profileRow}>
            <AvatarCircle initials={initials} imageUri={user?.avatarUrl} size={44} />
            <View style={styles.greetingContainer}>
              <Text style={styles.greetingText}>Practice Overview,</Text>
              <Text style={styles.userNameText}>{displayName}</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.bellButton}
            onPress={() => router.push('/notifications')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="notifications-outline" size={20} color={COLORS.textPrimary} />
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
          placeholder="Search schedule, deadlines..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
        />

        {/* 4 Stat Cards Row */}
        <View style={styles.statsRow}>
          <StatCard
            value={stats.hearings}
            label="Hearings"
            color={COLORS.blue}
            onPress={() => router.push('/(tabs)/calendar')}
          />
          <StatCard
            value={stats.deadlines}
            label="Deadlines"
            color={COLORS.red}
            onPress={() => router.push('/tasks')}
          />
          <StatCard
            value={stats.tasks}
            label="Tasks"
            color={COLORS.green}
            onPress={() => router.push('/tasks')}
          />
          <StatCard
            value={stats.pendingAmount}
            label="Pending"
            color={COLORS.amber}
            onPress={() => router.push('/payments')}
          />
        </View>

        {/* Today's Schedule Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Today's Schedule</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/calendar')}>
            <Text style={styles.viewAllText}>View All</Text>
          </TouchableOpacity>
        </View>

        {visibleHearings.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyCard}
            onPress={() => router.push('/calendar/new')}
            activeOpacity={0.7}
          >
            <Text style={styles.emptyText}>No hearings scheduled today. Tap to schedule one.</Text>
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
              accentColor={COLORS.blue}
              onPress={() => router.push(`/calendar/${hearing.id}`)}
            />
          ))
        )}

        {/* Upcoming Deadlines Section */}
        <View style={[styles.sectionHeaderRow, { marginTop: SPACING.lg }]}>
          <Text style={styles.sectionTitle}>Upcoming Deadlines</Text>
          <TouchableOpacity onPress={() => router.push('/tasks')}>
            <Text style={styles.viewAllText}>View All</Text>
          </TouchableOpacity>
        </View>

        {visibleTasks.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyCard}
            onPress={() => router.push('/tasks/new')}
            activeOpacity={0.7}
          >
            <Text style={styles.emptyText}>No upcoming task deadlines. Tap to add a task.</Text>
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

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xxl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  greetingContainer: { justifyContent: 'center' },
  greetingText: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 2 },
  userNameText: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.red,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  unreadBadgeText: { fontSize: 9, fontWeight: '800', color: COLORS.textInverse },
  statsRow: { flexDirection: 'row', gap: SPACING.sm, marginVertical: SPACING.md },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    marginBottom: SPACING.md,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  viewAllText: { fontSize: 13, fontWeight: '600', color: COLORS.blue },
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  deadlineLeft: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, flex: 1 },
  redDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.red },
  deadlineTitle: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary, marginBottom: 2 },
  deadlineSubtitle: { fontSize: 12, color: COLORS.textSecondary },
  todayTag: { fontSize: 12, fontWeight: '700', color: COLORS.red },
});

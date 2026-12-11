import React, { useCallback, useMemo, useRef, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { DatePickerStrip, DayItem } from '../../src/components/ui/DatePickerStrip';
import {
  CalendarDateMarkers,
  getMonthDateRange,
  MonthlyCalendarModal,
} from '../../src/components/ui/MonthlyCalendarModal';
import { ScheduleCard } from '../../src/components/ui/ScheduleCard';
import { AppButton } from '../../src/components/ui/AppButton';
import {
  formatHearingTime,
  HearingItem,
  hearingsService,
  HEARING_STATUS_LABELS,
  hearingStatusVariant,
} from '../../src/services/hearings.service';
import type { TaskItem } from '../../src/services/tasks.service';
import { formatDateDDMMYYYY, getLocalTodayIso } from '../../src/utils/date';
import { translate, usePrefsStore } from '../../src/stores/prefs.store';

const buildWeekDays = (anchorIso: string): DayItem[] => {
  const anchor = new Date(`${anchorIso}T00:00:00Z`);
  const day = anchor.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(anchor);
  monday.setUTCDate(anchor.getUTCDate() + diffToMonday);

  return Array.from({ length: 7 }, (_, index) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + index);
    return {
      dayName: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      dayNumber: d.getUTCDate(),
      dateString: d.toISOString().slice(0, 10),
    };
  });
};

const shiftDate = (isoDate: string, days: number): string => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function CalendarScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const language = usePrefsStore((s) => s.language);
  const todayIso = getLocalTodayIso();
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [hearings, setHearings] = useState<HearingItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [monthMarkers, setMonthMarkers] = useState<Record<string, CalendarDateMarkers>>({});
  const [isMonthModalVisible, setIsMonthModalVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const weekDays = useMemo(() => buildWeekDays(selectedDate), [selectedDate]);
  const weekStart = weekDays[0]?.dateString ?? selectedDate;
  const weekEnd = weekDays[weekDays.length - 1]?.dateString ?? selectedDate;

  const loadCalendar = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial' && !hasLoadedRef.current) setIsLoading(true);
      setError(null);

      try {
        const feed = await hearingsService.calendar({
          fromDate: `${weekStart}T00:00:00.000Z`,
          toDate: `${weekEnd}T23:59:59.999Z`,
        });
        setHearings(feed.hearings ?? []);
        setTasks(feed.tasks ?? []);
        hasLoadedRef.current = true;
      } catch (err) {
        setHearings([]);
        setTasks([]);
        setError(err instanceof Error ? err.message : 'Unable to load calendar events');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [weekStart, weekEnd],
  );

  const loadMonthMarkers = useCallback(async (year: number, monthIndex: number) => {
    try {
      const range = getMonthDateRange(year, monthIndex);
      const feed = await hearingsService.calendar(range);
      const next: Record<string, CalendarDateMarkers> = {};
      (feed.hearings ?? []).forEach((h) => {
        const key = h.date.slice(0, 10);
        next[key] = { ...next[key], hasHearing: true };
      });
      (feed.tasks ?? []).forEach((t) => {
        if (!t.dueDate) return;
        const key = t.dueDate.slice(0, 10);
        next[key] = { ...next[key], hasTask: true };
      });
      setMonthMarkers(next);
    } catch {
      // Optional visual markers; ignore if unavailable
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCalendar();
      const [y, m] = selectedDate.split('-').map(Number);
      if (Number.isFinite(y) && Number.isFinite(m)) {
        void loadMonthMarkers(y, m - 1);
      }
    }, [loadCalendar, loadMonthMarkers, selectedDate]),
  );

  const selectedHearings = useMemo(
    () => hearings.filter((h) => h.date.slice(0, 10) === selectedDate),
    [hearings, selectedDate],
  );

  const selectedTasks = useMemo(
    () => tasks.filter((t) => t.dueDate && t.dueDate.slice(0, 10) === selectedDate),
    [tasks, selectedDate],
  );

  const selectedHeading = useMemo(() => {
    const d = new Date(`${selectedDate}T00:00:00Z`);
    const weekday = d.toLocaleDateString('en-US', {
      weekday: 'long',
      timeZone: 'UTC',
    });
    const label = `${weekday}, ${formatDateDDMMYYYY(selectedDate)}`;
    return selectedDate === todayIso ? `Today · ${label}` : label;
  }, [selectedDate, todayIso]);

  const handleAddEvent = () => {
    Alert.alert('Add Calendar Item', 'Schedule a court hearing or create a filing deadline.', [
      { text: 'Schedule Hearing', onPress: () => router.push(`/calendar/new?date=${selectedDate}`) },
      { text: 'Add Task / Deadline', onPress: () => router.push(`/tasks/new?dueDate=${selectedDate}`) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateText}>Loading schedule…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load calendar</Text>
          <Text style={styles.stateText}>{error}</Text>
          <AppButton
            title="Retry"
            onPress={() => void loadCalendar()}
            variant="secondary"
            style={styles.retryBtn}
          />
        </View>
      );
    }

    if (selectedHearings.length === 0 && selectedTasks.length === 0) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="calendar-outline" size={40} color={colors.textMuted} />
          <Text style={styles.stateTitle}>No events on this date</Text>
          <Text style={styles.stateText}>
            Schedule a hearing or deadline to keep your practice calendar up to date.
          </Text>
          <AppButton
            title="Schedule Hearing"
            onPress={() => router.push(`/calendar/new?date=${selectedDate}`)}
            style={styles.retryBtn}
          />
        </View>
      );
    }

    return (
      <>
        {selectedHearings.map((hearing) => {
          const accentColor =
            hearing.status === 'COMPLETED'
              ? colors.green
              : hearing.status === 'ADJOURNED'
                ? colors.amber
                : colors.blue;

          return (
            <ScheduleCard
              key={hearing.id}
              title={hearing.title}
              subtitle={`${formatHearingTime(hearing.date)} · ${hearing.case.title} · ${hearing.court}${
                hearing.courtroom ? `, ${hearing.courtroom}` : ''
              }`}
              badgeLabel={HEARING_STATUS_LABELS[hearing.status]}
              badgeVariant={hearingStatusVariant(hearing.status)}
              accentColor={accentColor}
              onPress={() => router.push(`/calendar/${hearing.id}`)}
            />
          );
        })}

        {selectedTasks.map((task) => (
          <ScheduleCard
            key={task.id}
            title={task.title}
            subtitle={`Task Deadline${task.case ? ` · ${task.case.title}` : ''} · ${task.priority}`}
            badgeLabel="DEADLINE"
            badgeVariant="DEADLINE"
            accentColor={colors.red}
            onPress={() => router.push(`/tasks/edit?id=${task.id}`)}
          />
        ))}
      </>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{translate(language, 'calendar')}</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setSelectedDate(shiftDate(selectedDate, -7))}
              accessibilityLabel="Previous Week"
            >
              <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setSelectedDate(shiftDate(selectedDate, 7))}
              accessibilityLabel="Next Week"
            >
              <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, isMonthModalVisible && styles.iconBtnActive]}
              onPress={() => setIsMonthModalVisible(true)}
              accessibilityLabel="Open Monthly Calendar"
            >
              <Ionicons
                name={isMonthModalVisible ? 'calendar' : 'calendar-outline'}
                size={18}
                color={isMonthModalVisible ? colors.onPrimary : colors.blue}
              />
            </TouchableOpacity>
            <TouchableOpacity style={styles.addButton} onPress={handleAddEvent} activeOpacity={0.8}>
              <Ionicons name="add" size={22} color={colors.onPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        <DatePickerStrip
          days={weekDays}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
        />

        <View style={styles.dateHeader}>
          <Text style={styles.dateHeaderText} numberOfLines={1}>
            {selectedHeading}
          </Text>
          {selectedDate !== todayIso && (
            <TouchableOpacity onPress={() => setSelectedDate(todayIso)}>
              <Text style={styles.todayLink}>Today</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.timelineContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                void loadCalendar('refresh');
              }}
              tintColor={colors.primary}
            />
          }
        >
          {renderBody()}
        </ScrollView>

        <MonthlyCalendarModal
          visible={isMonthModalVisible}
          selectedDate={selectedDate}
          todayIso={todayIso}
          markersByDate={monthMarkers}
          onSelectDate={setSelectedDate}
          onMonthChange={loadMonthMarkers}
          onClose={() => setIsMonthModalVisible(false)}
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: SPACING.sm,
  },
  title: { fontSize: 24, fontWeight: '800' as const, color: COLORS.textPrimary },
  headerActions: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  iconBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  addButton: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginLeft: SPACING.xs,
  },
  dateHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginTop: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  dateHeaderText: {
    flex: 1,
    marginRight: SPACING.sm,
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
  },
  todayLink: { fontSize: 13, fontWeight: '700' as const, color: COLORS.blue },
  timelineContent: { paddingBottom: SPACING.xxl, flexGrow: 1 },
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
  retryBtn: { marginTop: SPACING.sm, minWidth: 150 },
});

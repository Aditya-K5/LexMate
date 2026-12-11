import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { StatusBadge } from '../../src/components/ui/StatusBadge';
import { SearchBar } from '../../src/components/ui/SearchBar';
import { AppButton } from '../../src/components/ui/AppButton';
import {
  TASK_FILTERS,
  TASK_FILTER_STATUS,
  TaskFilter,
  TaskItem,
  taskPriorityVariant,
  tasksService,
} from '../../src/services/tasks.service';
import { formatCaseDate } from '../../src/services/cases.service';
import { printReport } from '../../src/utils/print';

export default function TasksScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [selectedFilter, setSelectedFilter] = useState<TaskFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadTasks = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial' && !hasLoadedRef.current) setIsLoading(true);
      setError(null);

      try {
        const status =
          selectedFilter === 'All' ? undefined : TASK_FILTER_STATUS[selectedFilter];
        const res = await tasksService.list({
          search: debouncedSearch || undefined,
          status,
          limit: 50,
        });
        setTasks(res.data ?? []);
        hasLoadedRef.current = true;
      } catch (err) {
        setTasks([]);
        setError(err instanceof Error ? err.message : 'Unable to load tasks');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [debouncedSearch, selectedFilter],
  );

  useFocusEffect(
    useCallback(() => {
      void loadTasks();
    }, [loadTasks]),
  );

  const toggleTask = async (task: TaskItem) => {
    const nextStatus = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    try {
      await tasksService.update(task.id, { status: nextStatus });
    } catch (err) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
      Alert.alert('Update Failed', err instanceof Error ? err.message : 'Could not update task');
    }
  };

  const handleFilterSelect = (option: string) => {
    if ((TASK_FILTERS as readonly string[]).includes(option)) {
      setSelectedFilter(option as TaskFilter);
    }
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateText}>Loading tasks…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load tasks</Text>
          <Text style={styles.stateText}>{error}</Text>
          <AppButton
            title="Retry"
            onPress={() => void loadTasks()}
            variant="secondary"
            style={styles.retryBtn}
          />
        </View>
      );
    }

    if (tasks.length === 0) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="checkbox-outline" size={40} color={colors.textMuted} />
          <Text style={styles.stateTitle}>No tasks found</Text>
          <Text style={styles.stateText}>
            Add court filing deadlines, research items, or client follow-ups.
          </Text>
          <AppButton
            title="Create Task"
            onPress={() => router.push('/tasks/new')}
            style={styles.retryBtn}
          />
        </View>
      );
    }

    return tasks.map((t) => {
      const completed = t.status === 'COMPLETED';
      return (
        <View key={t.id} style={styles.taskCard}>
          <TouchableOpacity
            onPress={() => void toggleTask(t)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons
              name={completed ? 'checkmark-circle' : 'ellipse-outline'}
              size={24}
              color={completed ? colors.green : colors.textMuted}
              style={styles.checkIcon}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.taskInfo}
            onPress={() => router.push(`/tasks/edit?id=${t.id}`)}
            activeOpacity={0.7}
          >
            <Text style={[styles.taskTitle, completed && styles.completedTitle]}>{t.title}</Text>
            <Text style={styles.taskSub}>
              {t.case?.title ?? 'Practice Task'}
              {t.dueDate ? ` · Due ${formatCaseDate(t.dueDate)}` : ''}
              {t.assignedTo ? ` · ${t.assignedTo.name}` : ''}
            </Text>
          </TouchableOpacity>
          <StatusBadge label={t.priority} variant={taskPriorityVariant(t.priority)} />
        </View>
      );
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader
          title="Tasks & Deadlines"
          centeredTitle
          showBack
          rightAction={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <TouchableOpacity
                onPress={() =>
                  void printReport({
                    title: 'Tasks & Deadlines',
                    subtitle: `Filter: ${selectedFilter}${debouncedSearch ? ` · Search: "${debouncedSearch}"` : ''}`,
                    sections: [
                      {
                        heading: `Tasks (${tasks.length})`,
                        table: {
                          headers: ['Task', 'Case', 'Priority', 'Status', 'Due Date'],
                          rows: tasks.map((t) => [
                            t.title,
                            t.case?.title || '-',
                            t.priority,
                            t.status,
                            formatCaseDate(t.dueDate) ?? '-',
                          ]),
                        },
                      },
                    ],
                  })
                }
                accessibilityLabel="Print Tasks"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="print-outline" size={21} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/tasks/new')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="add" size={24} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          }
        />

        <SearchBar
          placeholder="Search tasks..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
        />

        <FilterPills
          options={TASK_FILTERS}
          selected={selectedFilter}
          onSelect={handleFilterSelect}
        />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                void loadTasks('refresh');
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
  listContent: { paddingVertical: SPACING.sm, paddingBottom: SPACING.xxl, flexGrow: 1 },
  taskCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  checkIcon: { marginRight: SPACING.md },
  taskInfo: { flex: 1, marginRight: SPACING.sm },
  taskTitle: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  completedTitle: { textDecorationLine: 'line-through' as const, color: COLORS.textMuted },
  taskSub: { fontSize: 12, color: COLORS.textSecondary },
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
  retryBtn: { marginTop: SPACING.sm, minWidth: 140 },
});

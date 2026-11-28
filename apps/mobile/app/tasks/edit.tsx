import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  ScrollView,
  ActivityIndicator,
  Text,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { TaskForm, TaskFormValues } from '../../src/components/forms/TaskForm';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { OrgUserItem, usersService } from '../../src/services/users.service';
import { TaskItem, tasksService } from '../../src/services/tasks.service';

export default function EditTaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [task, setTask] = useState<TaskItem | null>(null);
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [users, setUsers] = useState<OrgUserItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!id) {
        setErrorMessage('Task ID is missing');
        setIsLoading(false);
        return;
      }
      try {
        const [taskRes, casesRes, usersRes] = await Promise.all([
          tasksService.get(id),
          casesService.list({ limit: 50 }).catch(() => ({ data: [] })),
          usersService.list().catch(() => []),
        ]);
        setTask(taskRes);
        setCases(casesRes.data ?? []);
        setUsers(Array.isArray(usersRes) ? usersRes : []);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load task');
      } finally {
        setIsLoading(false);
      }
    };
    void load();
  }, [id]);

  const handleSubmit = useCallback(
    async (values: TaskFormValues) => {
      if (!id) return;
      setSubmitting(true);
      setErrorMessage(null);

      try {
        await tasksService.update(id, {
          title: values.title.trim(),
          description: values.description.trim() || null,
          caseId: values.caseId || null,
          assignedToId: values.assignedToId || null,
          dueDate: values.dueDate.trim() || null,
          priority: values.priority,
          status: values.status,
        });
        router.back();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to update task');
        setSubmitting(false);
      }
    },
    [id, router],
  );

  const handleDelete = () => {
    if (!id) return;
    Alert.alert('Delete Task', 'Are you sure you want to delete this task?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await tasksService.remove(id);
            router.back();
          } catch (err) {
            Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader
          title="Edit Task"
          showBack
          rightAction={
            <TouchableOpacity onPress={handleDelete}>
              <Ionicons name="trash-outline" size={20} color={colors.red} />
            </TouchableOpacity>
          }
        />
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Loading task…</Text>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {task && (
              <TaskForm
                mode="edit"
                initialValues={{
                  title: task.title,
                  description: task.description ?? '',
                  caseId: task.caseId ?? '',
                  assignedToId: task.assignedToId ?? '',
                  dueDate: task.dueDate ? task.dueDate.slice(0, 10) : '',
                  priority: task.priority,
                  status: task.status,
                }}
                cases={cases}
                users={users}
                submitting={submitting}
                errorMessage={errorMessage}
                submitLabel="Save Changes"
                onSubmit={handleSubmit}
              />
            )}
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  scrollContent: { paddingBottom: SPACING.xxxl },
  center: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, gap: SPACING.sm },
  loadingText: { fontSize: 13, color: COLORS.textSecondary },
});

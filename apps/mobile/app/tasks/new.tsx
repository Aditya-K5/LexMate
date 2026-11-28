import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { TaskForm, TaskFormValues } from '../../src/components/forms/TaskForm';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { OrgUserItem, usersService } from '../../src/services/users.service';
import { tasksService } from '../../src/services/tasks.service';

export default function NewTaskScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const { caseId, dueDate } = useLocalSearchParams<{ caseId?: string; dueDate?: string }>();
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [users, setUsers] = useState<OrgUserItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadRefs = async () => {
      try {
        const [casesRes, usersRes] = await Promise.all([
          casesService.list({ limit: 50 }).catch(() => ({ data: [] })),
          usersService.list().catch(() => []),
        ]);
        setCases(casesRes.data ?? []);
        setUsers(Array.isArray(usersRes) ? usersRes : []);
      } catch {
        // Ignore optional pickers
      }
    };
    void loadRefs();
  }, []);

  const handleSubmit = useCallback(
    async (values: TaskFormValues) => {
      setSubmitting(true);
      setErrorMessage(null);

      try {
        await tasksService.create({
          title: values.title.trim(),
          description: values.description.trim() || undefined,
          caseId: values.caseId || undefined,
          assignedToId: values.assignedToId || undefined,
          dueDate: values.dueDate.trim() || undefined,
          priority: values.priority,
        });
        router.back();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to create task');
        setSubmitting(false);
      }
    },
    [router],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="New Task" showBack />
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <TaskForm
            mode="create"
            initialValues={{ caseId: caseId ?? '', dueDate: dueDate ?? '' }}
            cases={cases}
            users={users}
            submitting={submitting}
            errorMessage={errorMessage}
            submitLabel="Create Task"
            onSubmit={handleSubmit}
          />
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  scrollContent: { paddingBottom: SPACING.xxxl },
});

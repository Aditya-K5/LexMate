import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';
import { AppTextInput } from '../ui/AppTextInput';
import { AppButton } from '../ui/AppButton';
import { FilterPills } from '../ui/FilterPills';
import type { CaseListItem } from '../../services/cases.service';
import type { OrgUserItem } from '../../services/users.service';
import {
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_OPTIONS,
  TaskPriority,
  TaskStatus,
} from '../../services/tasks.service';
import { isoToDisplayDate, parseDisplayDateToIso } from '../../utils/date';

export interface TaskFormValues {
  title: string;
  description: string;
  caseId: string;
  assignedToId: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
}

interface TaskFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<TaskFormValues>;
  cases: CaseListItem[];
  users: OrgUserItem[];
  submitting: boolean;
  errorMessage: string | null;
  submitLabel: string;
  onSubmit: (values: TaskFormValues) => void;
}

const DEFAULT_VALUES: TaskFormValues = {
  title: '',
  description: '',
  caseId: '',
  assignedToId: '',
  dueDate: '',
  priority: 'MEDIUM',
  status: 'PENDING',
};

export const TaskForm: React.FC<TaskFormProps> = ({
  mode,
  initialValues,
  cases,
  users,
  submitting,
  errorMessage,
  submitLabel,
  onSubmit,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [values, setValues] = useState<TaskFormValues>(() => ({
    ...DEFAULT_VALUES,
    ...initialValues,
    dueDate: initialValues?.dueDate ? isoToDisplayDate(initialValues.dueDate) : '',
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof TaskFormValues, string>>>({});

  const setField = (field: keyof TaskFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const validate = (): boolean => {
    const next: Partial<Record<keyof TaskFormValues, string>> = {};
    if (!values.title.trim()) next.title = 'Task title is required';
    else if (values.title.trim().length < 2) next.title = 'Title must be at least 2 characters';

    const due = values.dueDate.trim();
    if (due && !parseDisplayDateToIso(due)) {
      next.dueDate = 'Use DD/MM/YYYY format';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;
    onSubmit({
      ...values,
      dueDate: values.dueDate.trim() ? (parseDisplayDateToIso(values.dueDate) ?? values.dueDate) : '',
    });
  };

  return (
    <View style={styles.container}>
      {errorMessage && (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={16} color={colors.red} />
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      )}

      <AppTextInput
        label="Task Title"
        placeholder="e.g. File written submission"
        value={values.title}
        onChangeText={(t) => setField('title', t)}
        error={errors.title}
      />

      <AppTextInput
        label="Description (optional)"
        placeholder="Action details, court filing instructions..."
        value={values.description}
        onChangeText={(t) => setField('description', t)}
        multiline
        numberOfLines={3}
        style={styles.multiline}
      />

      <AppTextInput
        label="Due Date (DD/MM/YYYY, optional)"
        placeholder="01/12/2026"
        value={values.dueDate}
        onChangeText={(t) => setField('dueDate', t)}
        error={errors.dueDate}
      />

      <Text style={styles.label}>Priority</Text>
      <FilterPills
        options={TASK_PRIORITY_OPTIONS}
        selected={values.priority}
        onSelect={(p) => setField('priority', p)}
      />

      {mode === 'edit' && (
        <View style={styles.sectionBlock}>
          <Text style={styles.label}>Status</Text>
          <FilterPills
            options={TASK_STATUS_OPTIONS}
            selected={values.status}
            onSelect={(s) => setField('status', s)}
          />
        </View>
      )}

      {cases.length > 0 && (
        <View style={styles.sectionBlock}>
          <Text style={styles.label}>Link to Case (optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            <TouchableOpacity
              style={[styles.chip, !values.caseId && styles.chipSelected]}
              onPress={() => setField('caseId', '')}
            >
              <Text style={[styles.chipText, !values.caseId && styles.chipTextSelected]}>
                None
              </Text>
            </TouchableOpacity>
            {cases.map((c) => {
              const selected = c.id === values.caseId;
              return (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setField('caseId', c.id)}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>
                    {c.title}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {users.length > 0 && (
        <View style={styles.sectionBlock}>
          <Text style={styles.label}>Assign Team Member (optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            <TouchableOpacity
              style={[styles.chip, !values.assignedToId && styles.chipSelected]}
              onPress={() => setField('assignedToId', '')}
            >
              <Text style={[styles.chipText, !values.assignedToId && styles.chipTextSelected]}>
                Unassigned
              </Text>
            </TouchableOpacity>
            {users.map((u) => {
              const selected = u.id === values.assignedToId;
              return (
                <TouchableOpacity
                  key={u.id}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setField('assignedToId', u.id)}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {u.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      <AppButton
        title={submitLabel}
        onPress={handleSubmit}
        loading={submitting}
        style={styles.submitButton}
      />
    </View>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  container: { paddingTop: SPACING.sm },
  label: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  sectionBlock: {
    marginTop: SPACING.sm,
  },
  chipRow: {
    marginBottom: SPACING.md,
  },
  chip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginRight: SPACING.sm,
    maxWidth: 180,
  },
  chipSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  chipTextSelected: {
    color: COLORS.onPrimary,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top' as const,
    paddingTop: SPACING.md,
  },
  errorBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.sm,
    backgroundColor: COLORS.redLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.redDark,
    fontWeight: '600' as const,
  },
  submitButton: {
    marginTop: SPACING.md,
  },
});

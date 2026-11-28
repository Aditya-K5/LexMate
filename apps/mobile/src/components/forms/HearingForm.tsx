import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';
import { AppTextInput } from '../ui/AppTextInput';
import { AppButton } from '../ui/AppButton';
import { FilterPills } from '../ui/FilterPills';
import type { CaseListItem } from '../../services/cases.service';
import {
  getLocalTodayDisplay,
  isoToDisplayDate,
  parseDisplayDateToIso,
} from '../../utils/date';
import {
  HEARING_STATUS_LABELS,
  HEARING_STATUS_OPTIONS,
  HearingStatus,
} from '../../services/hearings.service';

export interface HearingFormValues {
  caseId: string;
  title: string;
  court: string;
  courtroom: string;
  judge: string;
  date: string; // DD/MM/YYYY (form display) / YYYY-MM-DD (onSubmit)
  time: string; // HH:MM
  status: HearingStatus;
  purpose: string;
  outcome: string;
  nextHearingDate: string;
}

interface HearingFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<HearingFormValues>;
  cases: CaseListItem[];
  isLoadingCases: boolean;
  submitting: boolean;
  errorMessage: string | null;
  submitLabel: string;
  onSubmit: (values: HearingFormValues) => void;
}

const DEFAULT_VALUES: HearingFormValues = {
  caseId: '',
  title: '',
  court: '',
  courtroom: '',
  judge: '',
  date: getLocalTodayDisplay(),
  time: '10:30',
  status: 'SCHEDULED',
  purpose: '',
  outcome: '',
  nextHearingDate: '',
};

const TIME_PATTERN = /^\d{2}:\d{2}$/;

export const HearingForm: React.FC<HearingFormProps> = ({
  mode,
  initialValues,
  cases,
  isLoadingCases,
  submitting,
  errorMessage,
  submitLabel,
  onSubmit,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [values, setValues] = useState<HearingFormValues>(() => ({
    ...DEFAULT_VALUES,
    ...initialValues,
    date: initialValues?.date ? isoToDisplayDate(initialValues.date) || DEFAULT_VALUES.date : DEFAULT_VALUES.date,
    nextHearingDate: initialValues?.nextHearingDate
      ? isoToDisplayDate(initialValues.nextHearingDate)
      : '',
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof HearingFormValues, string>>>({});

  const setField = (field: keyof HearingFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSelectCase = (item: CaseListItem) => {
    setValues((prev) => ({
      ...prev,
      caseId: item.id,
      court: prev.court || item.court,
      judge: prev.judge || item.judge || '',
      title: prev.title || `${item.title} Hearing`,
    }));
    if (errors.caseId) {
      setErrors((prev) => ({ ...prev, caseId: undefined }));
    }
  };

  const validate = (): boolean => {
    const next: Partial<Record<keyof HearingFormValues, string>> = {};

    if (!values.caseId) next.caseId = 'Select a case for this hearing';
    if (!values.title.trim()) next.title = 'Hearing title is required';
    if (!values.court.trim()) next.court = 'Court is required';
    if (!parseDisplayDateToIso(values.date)) next.date = 'Use DD/MM/YYYY format';
    if (!TIME_PATTERN.test(values.time.trim())) next.time = 'Use HH:MM (24h) format';

    const nextDate = values.nextHearingDate.trim();
    if (nextDate && !parseDisplayDateToIso(nextDate)) {
      next.nextHearingDate = 'Use DD/MM/YYYY format';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;
    onSubmit({
      ...values,
      date: parseDisplayDateToIso(values.date) ?? values.date,
      nextHearingDate: values.nextHearingDate.trim()
        ? (parseDisplayDateToIso(values.nextHearingDate) ?? values.nextHearingDate)
        : '',
    });
  };

  const statusLabels = HEARING_STATUS_OPTIONS.map((s) => HEARING_STATUS_LABELS[s]);

  return (
    <View style={styles.container}>
      {errorMessage && (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={16} color={colors.red} />
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      )}

      {/* Case Picker */}
      <Text style={styles.label}>Case</Text>
      {isLoadingCases ? (
        <Text style={styles.helperText}>Loading cases…</Text>
      ) : cases.length === 0 ? (
        <Text style={styles.helperText}>No cases available. Create a case first.</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {cases.map((item) => {
            const selected = item.id === values.caseId;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.caseChip, selected && styles.caseChipSelected]}
                onPress={() => handleSelectCase(item)}
                activeOpacity={0.7}
              >
                <Text style={[styles.caseChipTitle, selected && styles.caseChipTextSelected]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.caseChipSub, selected && styles.caseChipTextSelected]} numberOfLines={1}>
                  {item.caseNumber}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
      {errors.caseId && <Text style={styles.fieldError}>{errors.caseId}</Text>}

      <AppTextInput
        label="Hearing Title"
        placeholder="e.g. Arguments on Interim Relief"
        value={values.title}
        onChangeText={(t) => setField('title', t)}
        error={errors.title}
      />

      <AppTextInput
        label="Court"
        placeholder="e.g. Delhi High Court"
        value={values.court}
        onChangeText={(t) => setField('court', t)}
        error={errors.court}
      />

      <View style={styles.row}>
        <View style={styles.half}>
          <AppTextInput
            label="Courtroom (optional)"
            placeholder="e.g. Room 4"
            value={values.courtroom}
            onChangeText={(t) => setField('courtroom', t)}
          />
        </View>
        <View style={styles.half}>
          <AppTextInput
            label="Judge (optional)"
            placeholder="e.g. Justice Verma"
            value={values.judge}
            onChangeText={(t) => setField('judge', t)}
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.half}>
          <AppTextInput
            label="Date (DD/MM/YYYY)"
            placeholder="28/11/2026"
            value={values.date}
            onChangeText={(t) => setField('date', t)}
            error={errors.date}
          />
        </View>
        <View style={styles.half}>
          <AppTextInput
            label="Time (24h HH:MM)"
            placeholder="10:30"
            value={values.time}
            onChangeText={(t) => setField('time', t)}
            error={errors.time}
          />
        </View>
      </View>

      {mode === 'edit' && (
        <View style={styles.statusBlock}>
          <Text style={styles.label}>Status</Text>
          <FilterPills
            options={statusLabels}
            selected={HEARING_STATUS_LABELS[values.status]}
            onSelect={(label) => {
              const found = HEARING_STATUS_OPTIONS.find((s) => HEARING_STATUS_LABELS[s] === label);
              if (found) setField('status', found);
            }}
          />
        </View>
      )}

      <AppTextInput
        label="Purpose / Agenda (optional)"
        placeholder="Evidence recording, cross-examination..."
        value={values.purpose}
        onChangeText={(t) => setField('purpose', t)}
        multiline
        numberOfLines={2}
        style={styles.multiline}
      />

      {mode === 'edit' && (
        <>
          <AppTextInput
            label="Outcome / Order Summary (optional)"
            placeholder="Adjourned for final arguments..."
            value={values.outcome}
            onChangeText={(t) => setField('outcome', t)}
            multiline
            numberOfLines={2}
            style={styles.multiline}
          />
          <AppTextInput
            label="Next Hearing Date (DD/MM/YYYY, optional)"
            placeholder="15/12/2026"
            value={values.nextHearingDate}
            onChangeText={(t) => setField('nextHearingDate', t)}
            error={errors.nextHearingDate}
          />
        </>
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
  helperText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
  chipRow: {
    marginBottom: SPACING.md,
  },
  caseChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginRight: SPACING.sm,
    maxWidth: 190,
  },
  caseChipSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  caseChipTitle: {
    fontSize: 13,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
  },
  caseChipSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  caseChipTextSelected: {
    color: COLORS.onPrimary,
  },
  row: {
    flexDirection: 'row' as const,
    gap: SPACING.sm,
  },
  half: {
    flex: 1,
  },
  statusBlock: {
    marginBottom: SPACING.sm,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top' as const,
    paddingTop: SPACING.md,
  },
  fieldError: {
    fontSize: 12,
    color: COLORS.red,
    marginBottom: SPACING.sm,
    marginTop: -SPACING.xs,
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

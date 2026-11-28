import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';
import { AppTextInput } from '../ui/AppTextInput';
import { AppButton } from '../ui/AppButton';
import { AvatarCircle } from '../ui/AvatarCircle';
import { FilterPills } from '../ui/FilterPills';
import { MonthlyCalendarModal } from '../ui/MonthlyCalendarModal';
import { clientInitials, ClientListItem } from '../../services/clients.service';
import {
  CASE_STATUS_OPTIONS,
  CaseStatus,
  caseStatusLabel,
  formatCaseDate,
} from '../../services/cases.service';

export interface CaseFormValues {
  title: string;
  caseNumber: string;
  caseType: string;
  court: string;
  judge: string;
  clientId: string;
  status: CaseStatus;
  nextHearingDate: string;
  summary: string;
}

interface CaseFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<CaseFormValues>;
  autoCaseNumber?: string;
  clients: ClientListItem[];
  isLoadingClients: boolean;
  clientsError: string | null;
  submitting: boolean;
  errorMessage: string | null;
  submitLabel: string;
  onSubmit: (values: CaseFormValues) => void;
  onAddClient: () => void;
}

const DEFAULT_VALUES: CaseFormValues = {
  title: '',
  caseNumber: '',
  caseType: '',
  court: '',
  judge: '',
  clientId: '',
  status: 'ACTIVE',
  nextHearingDate: '',
  summary: '',
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const CaseForm: React.FC<CaseFormProps> = ({
  mode,
  initialValues,
  autoCaseNumber,
  clients,
  isLoadingClients,
  clientsError,
  submitting,
  errorMessage,
  submitLabel,
  onSubmit,
  onAddClient,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [values, setValues] = useState<CaseFormValues>({
    ...DEFAULT_VALUES,
    ...initialValues,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof CaseFormValues, string>>>({});
  const [calendarVisible, setCalendarVisible] = useState(false);

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;

  const setField = (field: keyof CaseFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const validate = (): boolean => {
    const next: Partial<Record<keyof CaseFormValues, string>> = {};

    if (!values.title.trim()) next.title = 'Case title is required';
    else if (values.title.trim().length < 3) next.title = 'Title must be at least 3 characters';

    if (mode === 'edit' && !values.caseNumber.trim()) next.caseNumber = 'Case number is required';
    if (!values.caseType.trim()) next.caseType = 'Case type is required';
    if (!values.court.trim()) next.court = 'Court is required';
    if (!values.clientId) next.clientId = 'Select the client for this case';

    const date = values.nextHearingDate.trim();
    if (date && !DATE_PATTERN.test(date)) {
      next.nextHearingDate = 'Use the format YYYY-MM-DD';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) {
      return;
    }
    onSubmit(values);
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
        label="Case Title"
        placeholder="e.g. Sharma vs Singh"
        value={values.title}
        onChangeText={(text) => setField('title', text)}
        error={errors.title}
      />

      {mode === 'create' ? (
        <View style={styles.autoCaseBox}>
          <View style={styles.autoCaseLeft}>
            <Ionicons name="document-text-outline" size={16} color={colors.blue} />
            <Text style={styles.autoCaseLabel}>Case Number (Auto)</Text>
          </View>
          <Text style={styles.autoCaseValue}>
            {autoCaseNumber || `${now.getFullYear()}-001`}
          </Text>
        </View>
      ) : (
        <AppTextInput
          label="Case Number"
          placeholder="e.g. 2026-001"
          value={values.caseNumber}
          onChangeText={(text) => setField('caseNumber', text)}
          autoCapitalize="characters"
          error={errors.caseNumber}
        />
      )}

      <AppTextInput
        label="Case Type"
        placeholder="e.g. Civil Suit"
        value={values.caseType}
        onChangeText={(text) => setField('caseType', text)}
        error={errors.caseType}
      />

      <AppTextInput
        label="Court"
        placeholder="e.g. District Court"
        value={values.court}
        onChangeText={(text) => setField('court', text)}
        error={errors.court}
      />

      <AppTextInput
        label="Judge (optional)"
        placeholder="e.g. Hon. Justice Verma"
        value={values.judge}
        onChangeText={(text) => setField('judge', text)}
      />

      <Text style={styles.label}>Next Hearing (optional)</Text>
      <TouchableOpacity
        style={[styles.datePickerBox, errors.nextHearingDate && styles.datePickerError]}
        onPress={() => setCalendarVisible(true)}
        activeOpacity={0.75}
      >
        <View style={styles.datePickerLeft}>
          <Ionicons
            name="calendar-outline"
            size={18}
            color={values.nextHearingDate ? colors.blue : colors.textMuted}
          />
          <Text
            style={[
              styles.datePickerText,
              !values.nextHearingDate && styles.datePickerPlaceholder,
            ]}
          >
            {values.nextHearingDate
              ? `${formatCaseDate(values.nextHearingDate)} (${values.nextHearingDate})`
              : 'Tap to select next hearing date'}
          </Text>
        </View>

        {values.nextHearingDate ? (
          <TouchableOpacity
            onPress={() => setField('nextHearingDate', '')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : (
          <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
        )}
      </TouchableOpacity>
      {errors.nextHearingDate && (
        <Text style={styles.fieldError}>{errors.nextHearingDate}</Text>
      )}

      <MonthlyCalendarModal
        visible={calendarVisible}
        selectedDate={
          DATE_PATTERN.test(values.nextHearingDate) ? values.nextHearingDate : todayIso
        }
        todayIso={todayIso}
        onSelectDate={(dateStr) => setField('nextHearingDate', dateStr)}
        onClose={() => setCalendarVisible(false)}
      />

      <Text style={styles.label}>Case Status</Text>
      <FilterPills
        options={CASE_STATUS_OPTIONS.map((status) => caseStatusLabel(status))}
        selected={caseStatusLabel(values.status)}
        onSelect={(label) => {
          const match = CASE_STATUS_OPTIONS.find((status) => caseStatusLabel(status) === label);
          if (match) {
            setValues((prev) => ({ ...prev, status: match }));
          }
        }}
      />

      <AppTextInput
        label="Case Summary (optional)"
        placeholder="Brief background, relief sought, current position"
        value={values.summary}
        onChangeText={(text) => setField('summary', text)}
        multiline
        style={styles.multiline}
      />

      <View style={styles.clientHeader}>
        <Text style={styles.label}>Client</Text>
        <TouchableOpacity onPress={onAddClient} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.addClientLink}>+ Add Client</Text>
        </TouchableOpacity>
      </View>

      {errors.clientId && <Text style={styles.fieldError}>{errors.clientId}</Text>}

      {isLoadingClients && <Text style={styles.hint}>Loading clients…</Text>}

      {!isLoadingClients && clientsError && <Text style={styles.fieldError}>{clientsError}</Text>}

      {!isLoadingClients && !clientsError && clients.length === 0 && (
        <Text style={styles.hint}>No clients yet. Add a client before creating a case.</Text>
      )}

      {clients.length > 0 && (
        <ScrollView
          style={styles.clientList}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        >
          {clients.map((client) => {
            const isSelected = client.id === values.clientId;
            return (
              <TouchableOpacity
                key={client.id}
                style={[styles.clientRow, isSelected && styles.clientRowSelected]}
                onPress={() => setField('clientId', client.id)}
                activeOpacity={0.7}
              >
                <AvatarCircle initials={clientInitials(client.name)} size={34} />
                <View style={styles.clientInfo}>
                  <Text style={styles.clientName} numberOfLines={1}>
                    {client.name}
                  </Text>
                  <Text style={styles.clientMeta} numberOfLines={1}>
                    {client.phone}
                  </Text>
                </View>
                {isSelected && (
                  <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <AppButton
        title={submitting ? 'Saving…' : submitLabel}
        onPress={handleSubmit}
        loading={submitting}
        disabled={submitting}
        style={styles.submitButton}
      />

      {mode === 'edit' && (
        <Text style={styles.hint}>Changes are saved to your organization&apos;s case record.</Text>
      )}
    </View>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  container: {
    paddingBottom: SPACING.xxxl,
  },
  errorBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.redLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.md,
    gap: SPACING.xs,
  },
  errorBannerText: {
    fontSize: 12,
    color: COLORS.redDark,
    flex: 1,
  },
  label: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  fieldError: {
    fontSize: 12,
    color: COLORS.red,
    marginBottom: SPACING.sm,
  },
  hint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: SPACING.sm,
  },
  multiline: {
    minHeight: 90,
    textAlignVertical: 'top' as const,
    paddingTop: SPACING.sm,
  },
  clientHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  addClientLink: {
    fontSize: 13,
    fontWeight: '700' as const,
    color: COLORS.blue,
    marginBottom: 6,
  },
  clientList: {
    maxHeight: 220,
    marginBottom: SPACING.lg,
  },
  clientRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  clientRowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surfaceSubtle,
  },
  clientInfo: {
    flex: 1,
    marginLeft: SPACING.sm,
    marginRight: SPACING.sm,
  },
  clientName: {
    fontSize: 13,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
  },
  clientMeta: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  submitButton: {
    marginTop: SPACING.sm,
  },
  datePickerBox: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 48,
    marginBottom: SPACING.md,
  },
  datePickerError: {
    borderColor: COLORS.red,
  },
  datePickerLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.sm,
    flex: 1,
  },
  datePickerText: {
    fontSize: 14,
    color: COLORS.textPrimary,
    fontWeight: '500' as const,
  },
  datePickerPlaceholder: {
    color: COLORS.textMuted,
    fontWeight: '400' as const,
  },
  autoCaseBox: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    backgroundColor: COLORS.blueLight,
    borderWidth: 1,
    borderColor: COLORS.blueBadge,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 44,
    marginBottom: SPACING.md,
  },
  autoCaseLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.xs,
  },
  autoCaseLabel: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textSecondary,
  },
  autoCaseValue: {
    fontSize: 14,
    fontWeight: '800' as const,
    color: COLORS.blue,
  },
});

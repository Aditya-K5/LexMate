import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';
import { AppTextInput } from '../ui/AppTextInput';
import { AppButton } from '../ui/AppButton';
import { FilterPills } from '../ui/FilterPills';
import type { ClientListItem } from '../../services/clients.service';
import type { CaseListItem } from '../../services/cases.service';
import { PAYMENT_STATUS_OPTIONS, PaymentStatus } from '../../services/payments.service';
import { isoToDisplayDate, parseDisplayDateToIso } from '../../utils/date';

export interface PaymentFormValues {
  clientId: string;
  caseId: string;
  invoiceNumber: string;
  amount: string;
  paidAmount: string;
  currency: string;
  status: PaymentStatus;
  dueDate: string;
}

interface PaymentFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<PaymentFormValues>;
  clients: ClientListItem[];
  cases: CaseListItem[];
  submitting: boolean;
  errorMessage: string | null;
  submitLabel: string;
  onSubmit: (values: PaymentFormValues) => void;
}

const DEFAULT_VALUES: PaymentFormValues = {
  clientId: '',
  caseId: '',
  invoiceNumber: '',
  amount: '',
  paidAmount: '0',
  currency: 'INR',
  status: 'PENDING',
  dueDate: '',
};

export const PaymentForm: React.FC<PaymentFormProps> = ({
  mode,
  initialValues,
  clients,
  cases,
  submitting,
  errorMessage,
  submitLabel,
  onSubmit,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [values, setValues] = useState<PaymentFormValues>(() => ({
    ...DEFAULT_VALUES,
    ...initialValues,
    dueDate: initialValues?.dueDate ? isoToDisplayDate(initialValues.dueDate) : '',
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof PaymentFormValues, string>>>({});

  const setField = (field: keyof PaymentFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const clientCases = values.clientId
    ? cases.filter((c) => c.clientId === values.clientId)
    : cases;

  const validate = (): boolean => {
    const next: Partial<Record<keyof PaymentFormValues, string>> = {};
    if (!values.clientId) next.clientId = 'Select a client for this invoice';

    const amt = Number(values.amount);
    if (!values.amount.trim() || Number.isNaN(amt) || amt <= 0) {
      next.amount = 'Enter a valid positive amount';
    }

    const paid = Number(values.paidAmount || '0');
    if (Number.isNaN(paid) || paid < 0) {
      next.paidAmount = 'Paid amount cannot be negative';
    } else if (!Number.isNaN(amt) && paid > amt) {
      next.paidAmount = 'Paid amount cannot exceed invoice amount';
    }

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

      {mode === 'create' && (
        <View style={styles.sectionBlock}>
          <Text style={styles.label}>Client</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            {clients.map((c) => {
              const selected = c.id === values.clientId;
              return (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => {
                    setValues((prev) => ({ ...prev, clientId: c.id, caseId: '' }));
                    if (errors.clientId) setErrors((prev) => ({ ...prev, clientId: undefined }));
                  }}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {c.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {errors.clientId && <Text style={styles.fieldError}>{errors.clientId}</Text>}
        </View>
      )}

      {clientCases.length > 0 && (
        <View style={styles.sectionBlock}>
          <Text style={styles.label}>Case (optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            <TouchableOpacity
              style={[styles.chip, !values.caseId && styles.chipSelected]}
              onPress={() => setField('caseId', '')}
            >
              <Text style={[styles.chipText, !values.caseId && styles.chipTextSelected]}>
                General Retainer
              </Text>
            </TouchableOpacity>
            {clientCases.map((c) => {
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

      <AppTextInput
        label="Invoice Number (optional — auto-generated if empty)"
        placeholder="#INV-2026-1001"
        value={values.invoiceNumber}
        onChangeText={(t) => setField('invoiceNumber', t)}
      />

      <View style={styles.row}>
        <View style={styles.half}>
          <AppTextInput
            label="Total Fee Amount"
            placeholder="30000"
            value={values.amount}
            onChangeText={(t) => setField('amount', t)}
            keyboardType="numeric"
            error={errors.amount}
          />
        </View>
        <View style={styles.half}>
          <AppTextInput
            label="Paid Amount"
            placeholder="0"
            value={values.paidAmount}
            onChangeText={(t) => setField('paidAmount', t)}
            keyboardType="numeric"
            error={errors.paidAmount}
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.half}>
          <AppTextInput
            label="Currency"
            placeholder="INR"
            value={values.currency}
            onChangeText={(t) => setField('currency', t)}
            autoCapitalize="characters"
          />
        </View>
        <View style={styles.half}>
          <AppTextInput
            label="Due Date (DD/MM/YYYY)"
            placeholder="15/12/2026"
            value={values.dueDate}
            onChangeText={(t) => setField('dueDate', t)}
            error={errors.dueDate}
          />
        </View>
      </View>

      {mode === 'edit' && (
        <View style={styles.sectionBlock}>
          <Text style={styles.label}>Status</Text>
          <FilterPills
            options={PAYMENT_STATUS_OPTIONS}
            selected={values.status}
            onSelect={(s) => setField('status', s)}
          />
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
    marginBottom: SPACING.xs,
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
    maxWidth: 190,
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
  row: {
    flexDirection: 'row' as const,
    gap: SPACING.sm,
  },
  half: {
    flex: 1,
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

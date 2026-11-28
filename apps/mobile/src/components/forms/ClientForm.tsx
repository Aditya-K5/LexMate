import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';
import { AppTextInput } from '../ui/AppTextInput';
import { AppButton } from '../ui/AppButton';

export interface ClientFormValues {
  name: string;
  phone: string;
  email: string;
  companyName: string;
  address: string;
  notes: string;
}

interface ClientFormProps {
  initialValues?: Partial<ClientFormValues>;
  submitting: boolean;
  errorMessage: string | null;
  submitLabel: string;
  onSubmit: (values: ClientFormValues) => void;
}

const DEFAULT_VALUES: ClientFormValues = {
  name: '',
  phone: '',
  email: '',
  companyName: '',
  address: '',
  notes: '',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ClientForm: React.FC<ClientFormProps> = ({
  initialValues,
  submitting,
  errorMessage,
  submitLabel,
  onSubmit,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [values, setValues] = useState<ClientFormValues>({
    ...DEFAULT_VALUES,
    ...initialValues,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof ClientFormValues, string>>>({});

  const setField = (field: keyof ClientFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const validate = (): boolean => {
    const next: Partial<Record<keyof ClientFormValues, string>> = {};

    if (!values.name.trim()) next.name = 'Client name is required';
    else if (values.name.trim().length < 2) next.name = 'Name must be at least 2 characters';

    if (!values.phone.trim()) next.phone = 'Phone number is required';
    else if (values.phone.trim().length < 7) next.phone = 'Phone must be at least 7 digits';

    const trimmedEmail = values.email.trim();
    if (trimmedEmail && !EMAIL_PATTERN.test(trimmedEmail)) {
      next.email = 'Enter a valid email address';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;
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
        label="Full Name / Organization"
        placeholder="e.g. Raj Sharma or ABC Ltd"
        value={values.name}
        onChangeText={(text) => setField('name', text)}
        error={errors.name}
      />

      <AppTextInput
        label="Phone Number"
        placeholder="e.g. +91 98765-43210"
        value={values.phone}
        onChangeText={(text) => setField('phone', text)}
        keyboardType="phone-pad"
        error={errors.phone}
      />

      <AppTextInput
        label="Email (optional)"
        placeholder="e.g. raj.sharma@email.com"
        value={values.email}
        onChangeText={(text) => setField('email', text)}
        keyboardType="email-address"
        autoCapitalize="none"
        error={errors.email}
      />

      <AppTextInput
        label="Company / Firm (optional)"
        placeholder="e.g. Sharma Enterprises Pvt Ltd"
        value={values.companyName}
        onChangeText={(text) => setField('companyName', text)}
      />

      <AppTextInput
        label="Address (optional)"
        placeholder="Street, City, State"
        value={values.address}
        onChangeText={(text) => setField('address', text)}
        multiline
        numberOfLines={2}
        style={styles.multilineInput}
      />

      <AppTextInput
        label="Notes (optional)"
        placeholder="Retainer terms, key contacts, background..."
        value={values.notes}
        onChangeText={(text) => setField('notes', text)}
        multiline
        numberOfLines={3}
        style={styles.multilineInput}
      />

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
  container: {
    paddingTop: SPACING.sm,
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
  multilineInput: {
    minHeight: 72,
    textAlignVertical: 'top' as const,
    paddingTop: SPACING.md,
  },
  submitButton: {
    marginTop: SPACING.md,
  },
});

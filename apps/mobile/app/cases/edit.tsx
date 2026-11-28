import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, ActivityIndicator, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AppButton } from '../../src/components/ui/AppButton';
import { CaseForm, CaseFormValues } from '../../src/components/forms/CaseForm';
import { useClients } from '../../src/hooks/useClients';
import { casesService, CaseWritePayload } from '../../src/services/cases.service';

export default function EditCaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { clients, isLoading, error: clientsError, reload } = useClients();

  const [initialValues, setInitialValues] = useState<Partial<CaseFormValues> | null>(null);
  const [isLoadingCase, setIsLoadingCase] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadCase = useCallback(async () => {
    if (!id) {
      setLoadError('No case was selected.');
      setIsLoadingCase(false);
      return;
    }

    setIsLoadingCase(true);
    setLoadError(null);

    try {
      const record = await casesService.get(id);
      setInitialValues({
        title: record.title,
        caseNumber: record.caseNumber,
        caseType: record.caseType,
        court: record.court,
        judge: record.judge ?? '',
        clientId: record.clientId,
        status: record.status,
        // The API stores a full ISO timestamp; the form uses YYYY-MM-DD.
        nextHearingDate: record.nextHearingDate ? record.nextHearingDate.slice(0, 10) : '',
        summary: record.summary ?? '',
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load this case.');
    } finally {
      setIsLoadingCase(false);
    }
  }, [id]);

  useEffect(() => {
    void loadCase();
  }, [loadCase]);

  const handleSubmit = useCallback(
    async (values: CaseFormValues) => {
      if (!id) {
        return;
      }

      setSubmitting(true);
      setErrorMessage(null);

      const payload: CaseWritePayload = {
        clientId: values.clientId,
        caseNumber: values.caseNumber.trim(),
        caseType: values.caseType.trim(),
        court: values.court.trim(),
        title: values.title.trim(),
        judge: values.judge.trim(),
        summary: values.summary.trim(),
        status: values.status,
        // `null` explicitly clears the hearing date on the backend.
        nextHearingDate: values.nextHearingDate.trim() || null,
      };

      try {
        await casesService.update(id, payload);
        router.back();
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to save changes. Please try again.',
        );
        setSubmitting(false);
      }
    },
    [id, router],
  );

  if (isLoadingCase) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.centeredText}>Loading case…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (loadError || !initialValues) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScreenHeader title="Edit Case" showBack />
          <View style={styles.centered}>
            <Ionicons name="alert-circle" size={36} color={colors.red} />
            <Text style={styles.centeredTitle}>Could not load this case</Text>
            <Text style={styles.centeredText}>{loadError}</Text>
            <AppButton title="Retry" onPress={loadCase} variant="outline" style={styles.retryButton} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Edit Case" showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <CaseForm
            mode="edit"
            initialValues={initialValues}
            clients={clients}
            isLoadingClients={isLoading}
            clientsError={clientsError}
            submitting={submitting}
            errorMessage={errorMessage}
            submitLabel="Save Changes"
            onSubmit={handleSubmit}
            onAddClient={() => router.push('/clients/new')}
          />

          {clientsError && (
            <AppButton
              title="Retry loading clients"
              onPress={reload}
              variant="outline"
              style={styles.retryButton}
            />
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  scrollContent: {
    paddingBottom: SPACING.xxxl,
  },
  centered: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
  },
  centeredTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginTop: SPACING.sm,
  },
  centeredText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
  },
  retryButton: {
    marginTop: SPACING.md,
    minWidth: 140,
  },
});
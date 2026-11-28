import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AppButton } from '../../src/components/ui/AppButton';
import { CaseForm, CaseFormValues } from '../../src/components/forms/CaseForm';
import { useClients } from '../../src/hooks/useClients';
import { casesService, CaseWritePayload } from '../../src/services/cases.service';

export default function NewCaseScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const { clients, isLoading, error: clientsError, reload } = useClients();

  const [autoCaseNumber, setAutoCaseNumber] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    casesService
      .getNextCaseNumber()
      .then((nextNum) => {
        if (active) setAutoCaseNumber(nextNum);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = useCallback(
    async (values: CaseFormValues) => {
      setSubmitting(true);
      setErrorMessage(null);

      const payload: CaseWritePayload = {
        clientId: values.clientId,
        caseType: values.caseType.trim(),
        court: values.court.trim(),
        title: values.title.trim(),
        judge: values.judge.trim() || undefined,
        summary: values.summary.trim() || undefined,
        status: values.status,
        // An empty date means "no hearing scheduled" - omit it so the
        // API does not receive an invalid date string.
        nextHearingDate: values.nextHearingDate.trim() || undefined,
      };

      try {
        const created = await casesService.create(payload);
        // `replace` keeps the Cases tab on the stack without a duplicate entry.
        router.replace(`/cases/${created.id}`);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to create the case. Please try again.',
        );
        setSubmitting(false);
      }
    },
    [router],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="New Case" showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <CaseForm
            mode="create"
            autoCaseNumber={autoCaseNumber}
            clients={clients}
            isLoadingClients={isLoading}
            clientsError={clientsError}
            submitting={submitting}
            errorMessage={errorMessage}
            submitLabel="Create Case"
            onSubmit={handleSubmit}
            onAddClient={() => router.push('/clients/new')}
          />

          {clientsError && (
            <View style={styles.retryRow}>
              <AppButton
                title="Retry loading clients"
                onPress={reload}
                variant="outline"
              />
            </View>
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
  retryRow: {
    marginTop: SPACING.md,
  },
});

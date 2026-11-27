import React, { useCallback, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, SPACING } from '../../src/theme/tokens';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AppButton } from '../../src/components/ui/AppButton';
import { CaseForm, CaseFormValues } from '../../src/components/forms/CaseForm';
import { useClients } from '../../src/hooks/useClients';
import { casesService, CaseWritePayload } from '../../src/services/cases.service';

export default function NewCaseScreen() {
  const router = useRouter();
  const { clients, isLoading, error: clientsError, reload } = useClients();

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = useCallback(
    async (values: CaseFormValues) => {
      setSubmitting(true);
      setErrorMessage(null);

      const payload: CaseWritePayload = {
        clientId: values.clientId,
        caseNumber: values.caseNumber.trim(),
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

const styles = StyleSheet.create({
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

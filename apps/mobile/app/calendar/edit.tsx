import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, ActivityIndicator, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { HearingForm, HearingFormValues } from '../../src/components/forms/HearingForm';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { HearingItem, hearingsService } from '../../src/services/hearings.service';

export default function EditHearingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [hearing, setHearing] = useState<HearingItem | null>(null);
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!id) {
        setErrorMessage('Hearing ID is missing');
        setIsLoading(false);
        return;
      }
      try {
        const [h, c] = await Promise.all([
          hearingsService.get(id),
          casesService.list({ limit: 50 }),
        ]);
        setHearing(h);
        setCases(c.data ?? []);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load hearing');
      } finally {
        setIsLoading(false);
      }
    };
    void load();
  }, [id]);

  const handleSubmit = useCallback(
    async (values: HearingFormValues) => {
      if (!id) return;
      setSubmitting(true);
      setErrorMessage(null);

      try {
        const isoDateTime = new Date(`${values.date.trim()}T${values.time.trim()}:00`).toISOString();
        await hearingsService.update(id, {
          caseId: values.caseId,
          title: values.title.trim(),
          court: values.court.trim(),
          courtroom: values.courtroom.trim() || null,
          judge: values.judge.trim() || null,
          date: isoDateTime,
          status: values.status,
          purpose: values.purpose.trim() || null,
          outcome: values.outcome.trim() || null,
          nextHearingDate: values.nextHearingDate.trim() || null,
        });
        router.back();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to update hearing');
        setSubmitting(false);
      }
    },
    [id, router],
  );

  const parsedDate = hearing ? new Date(hearing.date) : null;
  const hhmm = parsedDate
    ? `${String(parsedDate.getHours()).padStart(2, '0')}:${String(parsedDate.getMinutes()).padStart(2, '0')}`
    : '10:30';

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Edit Hearing" showBack />

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Loading hearing…</Text>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {hearing && (
              <HearingForm
                mode="edit"
                initialValues={{
                  caseId: hearing.caseId,
                  title: hearing.title,
                  court: hearing.court,
                  courtroom: hearing.courtroom ?? '',
                  judge: hearing.judge ?? '',
                  date: hearing.date.slice(0, 10),
                  time: hhmm,
                  status: hearing.status,
                  purpose: hearing.purpose ?? '',
                  outcome: hearing.outcome ?? '',
                  nextHearingDate: hearing.nextHearingDate
                    ? hearing.nextHearingDate.slice(0, 10)
                    : '',
                }}
                cases={cases}
                isLoadingCases={false}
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

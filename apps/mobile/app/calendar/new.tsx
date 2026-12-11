import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { HearingForm, HearingFormValues } from '../../src/components/forms/HearingForm';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { hearingsService } from '../../src/services/hearings.service';
import { getLocalTodayIso } from '../../src/utils/date';

export default function NewHearingScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const { date, caseId, court, courtroom, judge } = useLocalSearchParams<{
    date?: string;
    caseId?: string;
    court?: string;
    courtroom?: string;
    judge?: string;
  }>();
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [isLoadingCases, setIsLoadingCases] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadCases = async () => {
      try {
        const res = await casesService.list({ limit: 50 });
        setCases(res.data ?? []);
      } catch {
        setCases([]);
      } finally {
        setIsLoadingCases(false);
      }
    };
    void loadCases();
  }, []);

  const handleSubmit = useCallback(
    async (values: HearingFormValues) => {
      setSubmitting(true);
      setErrorMessage(null);

      try {
        const isoDateTime = new Date(`${values.date.trim()}T${values.time.trim()}:00`).toISOString();
        const created = await hearingsService.create({
          caseId: values.caseId,
          title: values.title.trim(),
          court: values.court.trim(),
          courtroom: values.courtroom.trim() || undefined,
          judge: values.judge.trim() || undefined,
          date: isoDateTime,
          purpose: values.purpose.trim() || undefined,
        });
        router.replace(`/calendar/${created.id}`);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to schedule hearing. Please try again.',
        );
        setSubmitting(false);
      }
    },
    [router],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Schedule Hearing" showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <HearingForm
            mode="create"
            initialValues={{
              date: date || getLocalTodayIso(),
              caseId: caseId || '',
              court: court || '',
              courtroom: courtroom || '',
              judge: judge || '',
            }}
            cases={cases}
            isLoadingCases={isLoadingCases}
            submitting={submitting}
            errorMessage={errorMessage}
            submitLabel="Schedule Hearing"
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

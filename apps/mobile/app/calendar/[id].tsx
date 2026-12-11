import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { StatusBadge } from '../../src/components/ui/StatusBadge';
import { AppButton } from '../../src/components/ui/AppButton';
import {
  formatHearingDate,
  formatHearingTime,
  HearingItem,
  hearingsService,
  HearingStatus,
  HEARING_STATUS_LABELS,
  hearingStatusVariant,
} from '../../src/services/hearings.service';
import { printReport } from '../../src/utils/print';

export default function HearingDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [hearing, setHearing] = useState<HearingItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHearing = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (!id) {
        setError('No hearing selected');
        setIsLoading(false);
        return;
      }
      if (mode === 'initial') setIsLoading(true);
      setError(null);
      try {
        const res = await hearingsService.get(id);
        setHearing(res);
      } catch (err) {
        setHearing(null);
        setError(err instanceof Error ? err.message : 'Unable to load hearing');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      void loadHearing();
    }, [loadHearing]),
  );

  const updateStatus = async (status: HearingStatus) => {
    if (!hearing) return;
    try {
      const updated = await hearingsService.update(hearing.id, { status });
      setHearing(updated);
    } catch (err) {
      Alert.alert('Update Failed', err instanceof Error ? err.message : 'Unable to update status');
    }
  };

  const confirmDelete = () => {
    if (!hearing) return;
    Alert.alert('Delete Hearing', 'Remove this hearing from your calendar?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await hearingsService.remove(hearing.id);
            router.back();
          } catch (err) {
            Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete');
          }
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScreenHeader title="Hearing Details" centeredTitle showBack />
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading hearing…</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !hearing) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScreenHeader title="Hearing Details" centeredTitle showBack />
          <View style={styles.center}>
            <Ionicons name="alert-circle" size={38} color={colors.red} />
            <Text style={styles.stateTitle}>Could not load hearing</Text>
            <Text style={styles.stateText}>{error ?? 'Hearing not found'}</Text>
            <AppButton
              title="Retry"
              onPress={() => void loadHearing()}
              variant="secondary"
              style={styles.retryBtn}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader
          title="Hearing Details"
          centeredTitle
          showBack
          rightAction={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <TouchableOpacity
                onPress={() =>
                  void printReport({
                    title: hearing.title,
                    subtitle: `${formatHearingDate(hearing.date)} · ${formatHearingTime(hearing.date)}`,
                    badge: HEARING_STATUS_LABELS[hearing.status],
                    sections: [
                      {
                        heading: 'Court & Bench',
                        rows: [
                          { label: 'Court', value: hearing.court },
                          { label: 'Courtroom', value: hearing.courtroom },
                          { label: 'Judge', value: hearing.judge },
                        ],
                      },
                      {
                        heading: 'Linked Case',
                        rows: [
                          { label: 'Case Title', value: hearing.case.title },
                          { label: 'Case Number', value: hearing.case.caseNumber },
                          { label: 'Case Type', value: hearing.case.caseType },
                          { label: 'Client', value: hearing.case.client?.name },
                        ],
                      },
                      ...(hearing.purpose || hearing.outcome || hearing.nextHearingDate
                        ? [
                            {
                              heading: 'Notes & Outcome',
                              rows: [
                                { label: 'Purpose', value: hearing.purpose },
                                { label: 'Outcome', value: hearing.outcome },
                                {
                                  label: 'Next Hearing Date',
                                  value: hearing.nextHearingDate
                                    ? formatHearingDate(hearing.nextHearingDate)
                                    : undefined,
                                },
                              ],
                            },
                          ]
                        : []),
                    ],
                  })
                }
                accessibilityLabel="Print Hearing"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="print-outline" size={21} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push(`/calendar/edit?id=${hearing.id}`)}>
                <Ionicons name="create-outline" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          }
        />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                void loadHearing('refresh');
              }}
              tintColor={colors.primary}
            />
          }
        >
          <View style={styles.heroCard}>
            <View style={styles.heroTop}>
              <Text style={styles.heroTitle}>{hearing.title}</Text>
              <StatusBadge
                label={HEARING_STATUS_LABELS[hearing.status]}
                variant={hearingStatusVariant(hearing.status)}
              />
            </View>
            <Text style={styles.heroDate}>
              {formatHearingDate(hearing.date)} · {formatHearingTime(hearing.date)}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Court & Bench</Text>
            <Text style={styles.detailRow}>Court: {hearing.court}</Text>
            {hearing.courtroom ? <Text style={styles.detailRow}>Courtroom: {hearing.courtroom}</Text> : null}
            {hearing.judge ? <Text style={styles.detailRow}>Judge: {hearing.judge}</Text> : null}
          </View>

          <TouchableOpacity
            style={styles.card}
            onPress={() => router.push(`/cases/${hearing.caseId}`)}
            activeOpacity={0.7}
          >
            <View style={styles.caseLinkRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionLabel}>Linked Case</Text>
                <Text style={styles.caseTitle}>{hearing.case.title}</Text>
                <Text style={styles.detailRow}>
                  Case No: {hearing.case.caseNumber} · {hearing.case.caseType}
                </Text>
                {hearing.case.client ? (
                  <Text style={styles.detailRow}>Client: {hearing.case.client.name}</Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </TouchableOpacity>

          {(hearing.purpose || hearing.outcome || hearing.nextHearingDate) && (
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>Notes & Outcome</Text>
              {hearing.purpose ? <Text style={styles.detailRow}>Purpose: {hearing.purpose}</Text> : null}
              {hearing.outcome ? <Text style={styles.detailRow}>Outcome: {hearing.outcome}</Text> : null}
              {hearing.nextHearingDate ? (
                <Text style={styles.detailRow}>
                  Next Date: {formatHearingDate(hearing.nextHearingDate)}
                </Text>
              ) : null}
            </View>
          )}

          <Text style={[styles.sectionLabel, { marginTop: SPACING.md }]}>Quick Actions</Text>
          <View style={styles.actionsGrid}>
            <AppButton
              title="Mark Completed"
              variant="secondary"
              onPress={() => void updateStatus('COMPLETED')}
              style={styles.gridBtn}
            />
            <AppButton
              title="Next Hearing"
              variant="outline"
              onPress={() =>
                router.push({
                  pathname: '/calendar/new',
                  params: {
                    caseId: hearing.caseId,
                    court: hearing.court,
                    ...(hearing.courtroom ? { courtroom: hearing.courtroom } : {}),
                    ...(hearing.judge ? { judge: hearing.judge } : {}),
                    ...(hearing.nextHearingDate
                      ? { date: hearing.nextHearingDate.slice(0, 10) }
                      : {}),
                  },
                })
              }
              style={styles.gridBtn}
            />
          </View>

          <AppButton
            title="Delete Hearing"
            variant="outline"
            textStyle={{ color: colors.red }}
            onPress={confirmDelete}
            style={styles.deleteBtn}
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
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  heroTop: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'flex-start' as const,
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  heroTitle: { flex: 1, fontSize: 18, fontWeight: '800' as const, color: COLORS.textPrimary },
  heroDate: { fontSize: 14, fontWeight: '600' as const, color: COLORS.blue },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: 4,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700' as const,
    color: COLORS.textSecondary,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  caseLinkRow: { flexDirection: 'row' as const, alignItems: 'center' as const },
  caseTitle: { fontSize: 15, fontWeight: '700' as const, color: COLORS.textPrimary },
  detailRow: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19 },
  actionsGrid: { flexDirection: 'row' as const, gap: SPACING.sm, marginTop: SPACING.xs },
  gridBtn: { flex: 1 },
  deleteBtn: { marginTop: SPACING.md },
  center: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, gap: SPACING.sm },
  stateTitle: { fontSize: 16, fontWeight: '700' as const, color: COLORS.textPrimary },
  stateText: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center' as const },
  retryBtn: { marginTop: SPACING.sm, minWidth: 120 },
});

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Pressable,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { StatusBadge } from '../../src/components/ui/StatusBadge';
import { SegmentedTabs } from '../../src/components/ui/SegmentedTabs';
import { DocumentCard } from '../../src/components/ui/DocumentCard';
import { ScheduleCard } from '../../src/components/ui/ScheduleCard';
import { AppButton } from '../../src/components/ui/AppButton';
import { AppTextInput } from '../../src/components/ui/AppTextInput';
import { ActionSheetModal } from '../../src/components/ui/ActionSheetModal';
import {
  casesService,
  CaseDetail,
  CaseTask,
  CaseTimelineEvent,
  formatCaseCurrency,
  formatCaseDate,
  caseStatusLabel,
  caseStatusVariant,
} from '../../src/services/cases.service';
import { getLocalTodayDisplay, parseDisplayDateToIso } from '../../src/utils/date';
import { tasksService } from '../../src/services/tasks.service';
import { printReport } from '../../src/utils/print';

type TimelineEntry = {
  id: string;
  source: 'hearing' | 'event';
  date: string;
  title: string;
  subtitle: string;
  badge: string;
  accent: string;
};

const getHearingAccent = (status: string, colors: ThemeColors): string => {
  switch (status) {
    case 'ADJOURNED':
      return colors.amber;
    case 'COMPLETED':
      return colors.green;
    case 'CANCELLED':
      return colors.textMuted;
    case 'SCHEDULED':
    default:
      return colors.blue;
  }
};

const HEARING_BADGES: Record<string, string> = {
  SCHEDULED: 'HEARING',
  ADJOURNED: 'ON HOLD',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
};

const EVENT_BADGES: Record<string, string> = {
  HEARING: 'HEARING',
  FILING: 'FILING',
  ORDER: 'ORDER',
  MEETING: 'MEETING',
  NOTE: 'NOTE',
};

const getEventAccent = (type: string, colors: ThemeColors): string => {
  switch (type) {
    case 'FILING':
      return colors.green;
    case 'ORDER':
      return colors.amber;
    case 'HEARING':
    case 'MEETING':
      return colors.blue;
    case 'NOTE':
    default:
      return colors.textMuted;
  }
};

const TASK_STATUS_LABELS: Record<CaseTask['status'], string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export default function CaseDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [activeTab, setActiveTab] = useState('Overview');

  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timelineModalVisible, setTimelineModalVisible] = useState(false);
  const [tlTitle, setTlTitle] = useState('');
  const [tlDesc, setTlDesc] = useState('');
  const [tlDate, setTlDate] = useState(() => getLocalTodayDisplay());
  const [tlType, setTlType] = useState<CaseTimelineEvent['type']>('NOTE');
  const [savingTimeline, setSavingTimeline] = useState(false);
  const [optionsVisible, setOptionsVisible] = useState(false);

  const loadCase = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (!id) {
        setError('No case was selected.');
        setIsLoading(false);
        return;
      }

      if (mode === 'initial') {
        setIsLoading(true);
      }
      setError(null);

      try {
        const record = await casesService.get(id);
        setCaseData(record);
      } catch (err) {
        setCaseData(null);
        setError(
          err instanceof Error ? err.message : 'Unable to load this case. Please try again.',
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      void loadCase();
    }, [loadCase]),
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    void loadCase('refresh');
  };

  const handleEdit = () => {
    if (caseData) {
      router.push({ pathname: '/cases/edit', params: { id: caseData.id } });
    }
  };

  const confirmDeleteCase = () => {
    if (!caseData) return;
    Alert.alert(
      'Delete Case',
      `Are you sure you want to delete "${caseData.title}" (${caseData.caseNumber})? This also deletes its scheduled hearings and timeline history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Case',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await casesService.remove(caseData.id);
                router.back();
              } catch (err) {
                Alert.alert(
                  'Delete Failed',
                  err instanceof Error ? err.message : 'Unable to delete this case.',
                );
              }
            })();
          },
        },
      ],
    );
  };

  const handleMoreOptions = () => {
    setOptionsVisible(true);
  };

  const handleAddDocument = () => {
    if (caseData) {
      router.push(`/documents/new?caseId=${caseData.id}&clientId=${caseData.clientId}`);
    } else {
      router.push('/documents/new');
    }
  };

  const handleAddTask = () => {
    if (caseData) {
      router.push(`/tasks/new?caseId=${caseData.id}`);
    } else {
      router.push('/tasks/new');
    }
  };

  const openTimelineModal = () => {
    setTlTitle('');
    setTlDesc('');
    setTlDate(getLocalTodayDisplay());
    setTlType('NOTE');
    setTimelineModalVisible(true);
  };

  const handleSaveTimeline = async () => {
    if (!caseData) return;
    if (tlTitle.trim().length < 2) {
      Alert.alert('Title Required', 'Please enter a timeline title (at least 2 characters).');
      return;
    }

    setSavingTimeline(true);
    try {
      const isoDate = parseDisplayDateToIso(tlDate);
      const parsedDate = isoDate
        ? new Date(`${isoDate}T09:00:00.000Z`).toISOString()
        : new Date().toISOString();
      const created = await casesService.addTimelineEvent(caseData.id, {
        title: tlTitle.trim(),
        description: tlDesc.trim() || undefined,
        date: parsedDate,
        type: tlType,
      });
      setCaseData((prev) =>
        prev
          ? {
              ...prev,
              timelineEvents: [created, ...prev.timelineEvents],
            }
          : prev,
      );
      setTimelineModalVisible(false);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save timeline event');
    } finally {
      setSavingTimeline(false);
    }
  };

  const handleToggleCaseTask = async (task: CaseTask) => {
    if (!caseData) return;
    const nextStatus: CaseTask['status'] =
      task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    setCaseData((prev) =>
      prev
        ? {
            ...prev,
            tasks: prev.tasks.map((t) =>
              t.id === task.id ? { ...t, status: nextStatus } : t,
            ),
          }
        : prev,
    );
    try {
      await tasksService.update(task.id, { status: nextStatus });
    } catch (err) {
      setCaseData((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.map((t) => (t.id === task.id ? task : t)),
            }
          : prev,
      );
      Alert.alert('Update Failed', err instanceof Error ? err.message : 'Unable to update task');
    }
  };

  const buildTimeline = (record: CaseDetail): TimelineEntry[] => {
    const fromHearings: TimelineEntry[] = record.hearings.map((hearing) => ({
      id: hearing.id,
      source: 'hearing',
      date: hearing.date,
      title: hearing.title,
      subtitle: [formatCaseDate(hearing.date), hearing.court, hearing.judge]
        .filter((part) => Boolean(part) && part !== '—')
        .join(' • '),
      badge: HEARING_BADGES[hearing.status] ?? hearing.status,
      accent: getHearingAccent(hearing.status, colors),
    }));

    const fromEvents: TimelineEntry[] = record.timelineEvents.map((event) => ({
      id: event.id,
      source: 'event',
      date: event.date,
      title: event.title,
      subtitle: [formatCaseDate(event.date), event.description]
        .filter((part) => Boolean(part) && part !== '—')
        .join(' • '),
      badge: EVENT_BADGES[event.type] ?? event.type,
      accent: getEventAccent(event.type, colors),
    }));

    return [...fromHearings, ...fromEvents].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScreenHeader title="Case Details" centeredTitle showBack />
          <View style={styles.stateContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading case…</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !caseData) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScreenHeader title="Case Details" centeredTitle showBack />
          <View style={styles.stateContainer}>
            <Ionicons name="alert-circle" size={36} color={colors.red} />
            <Text style={styles.stateTitle}>Could not load this case</Text>
            <Text style={styles.stateText}>{error}</Text>
            <AppButton
              title="Retry"
              onPress={() => void loadCase()}
              variant="outline"
              style={styles.retryButton}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const financials = caseData.financials;
  const hasFinancials = financials.paymentCount > 0;
  const timeline = buildTimeline(caseData);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Header */}
        <ScreenHeader
          title="Case Details"
          centeredTitle
          showBack
          rightAction={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <TouchableOpacity
                onPress={() =>
                  void printReport({
                    title: caseData.title,
                    subtitle: `Case No: ${caseData.caseNumber} · ${caseData.court}`,
                    badge: caseStatusLabel(caseData.status),
                    sections: [
                      {
                        heading: 'Case Summary',
                        rows: [
                          { label: 'Case Number', value: caseData.caseNumber },
                          { label: 'Case Type', value: caseData.caseType },
                          { label: 'Court', value: caseData.court },
                          { label: 'Judge', value: caseData.judge },
                          { label: 'Client', value: caseData.client?.name },
                          { label: 'Next Hearing', value: formatCaseDate(caseData.nextHearingDate) },
                          { label: 'Assigned Lawyer', value: caseData.assignedLawyer?.name },
                        ],
                        paragraphs: caseData.summary ? [caseData.summary] : undefined,
                      },
                      ...(caseData.financials
                        ? [
                            {
                              heading: 'Financial Summary',
                              rows: [
                                {
                                  label: 'Total Fee',
                                  value: formatCaseCurrency(caseData.financials.totalFee),
                                },
                                {
                                  label: 'Paid Amount',
                                  value: formatCaseCurrency(caseData.financials.paid),
                                },
                                {
                                  label: 'Pending Balance',
                                  value: formatCaseCurrency(caseData.financials.pending),
                                },
                              ],
                            },
                          ]
                        : []),
                      ...(caseData.hearings && caseData.hearings.length > 0
                        ? [
                            {
                              heading: 'Hearings',
                              table: {
                                headers: ['Date', 'Title', 'Status', 'Outcome'],
                                rows: caseData.hearings.map((h) => [
                                  formatCaseDate(h.date) ?? '-',
                                  h.title,
                                  h.status,
                                  h.outcome || '-',
                                ]),
                              },
                            },
                          ]
                        : []),
                      ...(caseData.tasks && caseData.tasks.length > 0
                        ? [
                            {
                              heading: 'Tasks',
                              table: {
                                headers: ['Task', 'Due Date', 'Priority', 'Status'],
                                rows: caseData.tasks.map((t) => [
                                  t.title,
                                  formatCaseDate(t.dueDate) ?? '-',
                                  t.priority,
                                  TASK_STATUS_LABELS[t.status],
                                ]),
                              },
                            },
                          ]
                        : []),
                    ],
                  })
                }
                accessibilityLabel="Print Case"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="print-outline" size={21} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={handleMoreOptions} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="ellipsis-horizontal" size={20} color={colors.textPrimary} />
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
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
        >
          {/* Top Title & Status Block */}
          <View style={styles.heroSection}>
            <View style={styles.heroTitleRow}>
              <Text style={styles.heroTitle}>{caseData.title}</Text>
              <StatusBadge
                label={caseStatusLabel(caseData.status)}
                variant={caseStatusVariant(caseData.status)}
              />
            </View>
            <Text style={styles.heroSubtitle}>
              {caseData.caseType} • {caseData.court} • Case No: {caseData.caseNumber}
            </Text>
          </View>

          {/* 3 Horizontal Metadata Boxes */}
          <View style={styles.metaRow}>
            <TouchableOpacity
              style={styles.metaCard}
              onPress={() => router.push(`/clients/${caseData.clientId}`)}
              activeOpacity={0.7}
            >
              <Text style={styles.metaLabel}>Client</Text>
              <Text style={styles.metaValue} numberOfLines={1}>{caseData.client?.name ?? '—'}</Text>
            </TouchableOpacity>

            <View style={styles.metaCard}>
              <Text style={styles.metaLabel}>Court</Text>
              <Text style={styles.metaValue} numberOfLines={1}>{caseData.court}</Text>
            </View>

            <View style={styles.metaCard}>
              <Text style={styles.metaLabel}>Next Hearing</Text>
              <Text style={styles.metaValue} numberOfLines={1}>
                {formatCaseDate(caseData.nextHearingDate)}
              </Text>
            </View>
          </View>

          {/* 4 Segmented Tabs */}
          <SegmentedTabs
            tabs={['Overview', 'Timeline', 'Documents', 'Tasks']}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />

          {/* Tab 1: Overview */}
          {activeTab === 'Overview' && (
            <View>
              {/* Case Summary */}
              <Text style={styles.sectionHeading}>Case Summary</Text>
              <View style={styles.card}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Case Type</Text>
                  <Text style={styles.summaryValue}>{caseData.caseType}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Court</Text>
                  <Text style={styles.summaryValue}>{caseData.court}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Case Number</Text>
                  <Text style={styles.summaryValue}>{caseData.caseNumber}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Judge</Text>
                  <Text style={styles.summaryValue}>{caseData.judge || '—'}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Client</Text>
                  <Text style={styles.summaryValue} numberOfLines={1}>
                    {caseData.client?.name ?? '—'}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Assigned Lawyer</Text>
                  <Text style={styles.summaryValue} numberOfLines={1}>
                    {caseData.assignedLawyer?.name ?? 'Unassigned'}
                  </Text>
                </View>
                <View style={[styles.summaryRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.summaryLabel}>Next Hearing</Text>
                  <Text style={styles.summaryValue}>
                    {formatCaseDate(caseData.nextHearingDate)}
                  </Text>
                </View>
              </View>

              {/* Case Summary text */}
              {caseData.summary ? (
                <>
                  <Text style={[styles.sectionHeading, { marginTop: SPACING.lg }]}>
                    Description
                  </Text>
                  <View style={styles.card}>
                    <Text style={styles.summaryBody}>{caseData.summary}</Text>
                  </View>
                </>
              ) : null}

              {/* Financials */}
              <Text style={[styles.sectionHeading, { marginTop: SPACING.lg }]}>Financials</Text>
              {hasFinancials ? (
                <View style={styles.financialsRow}>
                  <View style={styles.financialCard}>
                    <Text style={styles.financialLabel}>Total Fee</Text>
                    <Text style={[styles.financialValue, { color: colors.textPrimary }]}>
                      {formatCaseCurrency(financials.totalFee, financials.currency)}
                    </Text>
                  </View>

                  <View style={styles.financialCard}>
                    <Text style={styles.financialLabel}>Paid</Text>
                    <Text style={[styles.financialValue, { color: colors.green }]}>
                      {formatCaseCurrency(financials.paid, financials.currency)}
                    </Text>
                  </View>

                  <View style={styles.financialCard}>
                    <Text style={styles.financialLabel}>Pending</Text>
                    <Text style={[styles.financialValue, { color: colors.red }]}>
                      {formatCaseCurrency(financials.pending, financials.currency)}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.card}>
                  <Text style={styles.summaryBody}>
                    No payments have been recorded for this case yet.
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Tab 2: Timeline */}
          {activeTab === 'Timeline' && (
            <View>
              <Text style={styles.sectionHeading}>Hearings & Events Timeline</Text>
              {timeline.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="time-outline" size={28} color={colors.textMuted} />
                  <Text style={styles.emptyText}>
                    No hearings or events recorded for this case yet.
                  </Text>
                </View>
              ) : (
                timeline.map((entry) => (
                  <ScheduleCard
                    key={entry.id}
                    title={entry.title}
                    subtitle={entry.subtitle}
                    badgeLabel={entry.badge}
                    accentColor={entry.accent}
                    onPress={
                      entry.source === 'hearing'
                        ? () => router.push(`/calendar/${entry.id}`)
                        : undefined
                    }
                  />
                ))
              )}
            </View>
          )}

          {/* Tab 3: Documents */}
          {activeTab === 'Documents' && (
            <View>
              <Text style={styles.sectionHeading}>Case Files ({caseData.documents.length})</Text>
              {caseData.documents.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="document-text-outline" size={28} color={colors.textMuted} />
                  <Text style={styles.emptyText}>No documents attached to this case yet.</Text>
                </View>
              ) : (
                caseData.documents.map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    title={doc.fileName}
                    subtitle={`${doc.category ?? 'Case Document'} • ${formatCaseDate(doc.createdAt)}`}
                    type={doc.mimeType}
                    onPress={() => router.push(`/documents?caseId=${caseData.id}`)}
                  />
                ))
              )}
            </View>
          )}

          {/* Tab 4: Tasks */}
          {activeTab === 'Tasks' && (
            <View>
              <Text style={styles.sectionHeading}>Case Tasks ({caseData.tasks.length})</Text>
              {caseData.tasks.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="checkbox-outline" size={28} color={colors.textMuted} />
                  <Text style={styles.emptyText}>No tasks for this case yet.</Text>
                </View>
              ) : (
                <View style={styles.card}>
                  {caseData.tasks.map((task, index) => (
                    <TouchableOpacity
                      key={task.id}
                      style={[
                        styles.taskRow,
                        index < caseData.tasks.length - 1 && {
                          borderBottomWidth: 1,
                          marginBottom: SPACING.sm,
                          paddingBottom: SPACING.sm,
                          borderBottomColor: colors.border,
                        },
                      ]}
                      activeOpacity={0.75}
                      onPress={() => router.push(`/tasks/edit?id=${task.id}`)}
                    >
                      <TouchableOpacity
                        onPress={() => void handleToggleCaseTask(task)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        accessibilityLabel="Toggle task completion"
                      >
                        <Ionicons
                          name={task.status === 'COMPLETED' ? 'checkmark-circle' : 'checkbox-outline'}
                          size={20}
                          color={task.status === 'COMPLETED' ? colors.green : colors.primary}
                        />
                      </TouchableOpacity>
                      <View style={styles.taskInfo}>
                        <Text style={styles.taskTitle}>{task.title}</Text>
                        <Text style={styles.taskMeta}>
                          {task.dueDate ? `Due: ${formatCaseDate(task.dueDate)} • ` : ''}
                          {TASK_STATUS_LABELS[task.status]}
                        </Text>
                      </View>
                      <StatusBadge
                        label={TASK_STATUS_LABELS[task.status]}
                        variant={
                          task.status === 'COMPLETED'
                            ? 'COMPLETED'
                            : task.status === 'IN_PROGRESS'
                              ? 'ONGOING'
                              : 'PENDING'
                        }
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* Bottom CTA Button */}
        <View style={styles.footerContainer}>
          {activeTab === 'Timeline' ? (
            <AppButton title="Add Timeline" onPress={openTimelineModal} variant="primary" />
          ) : activeTab === 'Tasks' ? (
            <AppButton title="Add Tasks" onPress={handleAddTask} variant="primary" />
          ) : (
            <AppButton title="Add Document" onPress={handleAddDocument} variant="primary" />
          )}
        </View>

        {/* Add Timeline Event Modal */}
        <Modal
          visible={timelineModalVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setTimelineModalVisible(false)}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setTimelineModalVisible(false)}
          >
            <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Add Timeline Event</Text>
                <TouchableOpacity onPress={() => setTimelineModalVisible(false)}>
                  <Ionicons name="close" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalFieldLabel}>Event Type</Text>
              <View style={styles.typeChipRow}>
                {(['NOTE', 'FILING', 'ORDER', 'MEETING', 'HEARING'] as const).map((t) => {
                  const selected = tlType === t;
                  return (
                    <TouchableOpacity
                      key={t}
                      style={[styles.typeChip, selected && styles.typeChipSelected]}
                      onPress={() => setTlType(t)}
                    >
                      <Text
                        style={[styles.typeChipText, selected && styles.typeChipTextSelected]}
                      >
                        {t}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <AppTextInput
                label="Title"
                placeholder="e.g. Written Statement Filed"
                value={tlTitle}
                onChangeText={setTlTitle}
              />

              <AppTextInput
                label="Date (DD/MM/YYYY)"
                placeholder="DD/MM/YYYY"
                value={tlDate}
                onChangeText={setTlDate}
              />

              <AppTextInput
                label="Notes (optional)"
                placeholder="Summary or next steps..."
                value={tlDesc}
                onChangeText={setTlDesc}
                multiline
                numberOfLines={2}
              />

              <AppButton
                title="Save Timeline Event"
                onPress={() => void handleSaveTimeline()}
                loading={savingTimeline}
              />
            </Pressable>
          </Pressable>
        </Modal>

        <ActionSheetModal
          visible={optionsVisible}
          title="Case Options"
          subtitle={caseData ? `${caseData.caseNumber} • ${caseData.title}` : undefined}
          onClose={() => setOptionsVisible(false)}
          options={
            caseData
              ? [
                  { label: 'Edit Case', icon: 'create-outline', onPress: handleEdit },
                  {
                    label: 'Schedule Hearing',
                    icon: 'calendar-outline',
                    onPress: () => router.push(`/calendar/new?caseId=${caseData.id}`),
                  },
                  {
                    label: 'Add Task',
                    icon: 'checkbox-outline',
                    onPress: () => router.push(`/tasks/new?caseId=${caseData.id}`),
                  },
                  {
                    label: 'Record Payment',
                    icon: 'card-outline',
                    onPress: () =>
                      router.push(`/payments/new?clientId=${caseData.clientId}&caseId=${caseData.id}`),
                  },
                  {
                    label: 'Delete Case',
                    icon: 'trash-outline',
                    destructive: true,
                    onPress: confirmDeleteCase,
                  },
                ]
              : []
          }
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  stateContainer: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: SPACING.xxxl,
    gap: SPACING.xs,
  },
  stateTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginTop: SPACING.sm,
  },
  stateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  retryButton: {
    marginTop: SPACING.md,
    minWidth: 140,
  },
  emptyCard: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: SPACING.sm,
    paddingVertical: SPACING.xxl,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
  },
  summaryBody: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  taskInfo: {
    flex: 1,
    marginLeft: SPACING.sm,
    marginRight: SPACING.sm,
  },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  scrollContent: {
    paddingBottom: SPACING.xxxl * 2,
  },
  heroSection: {
    marginVertical: SPACING.sm,
  },
  heroTitleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    flex: 1,
    marginRight: SPACING.sm,
  },
  heroSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  metaRow: {
    flexDirection: 'row' as const,
    gap: SPACING.sm,
    marginVertical: SPACING.md,
  },
  metaCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
  },
  metaLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  metaValue: {
    fontSize: 12,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  summaryRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  summaryLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
    maxWidth: '65%' as const,
    textAlign: 'right' as const,
  },
  financialsRow: {
    flexDirection: 'row' as const,
    gap: SPACING.sm,
  },
  financialCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    alignItems: 'center' as const,
  },
  financialLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  financialValue: {
    fontSize: 16,
    fontWeight: '800' as const,
  },
  taskRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  taskTitle: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  taskMeta: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  footerContainer: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  modalCard: {
    width: '100%' as const,
    maxWidth: 420,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  modalHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: SPACING.md,
  },
  modalTitle: { fontSize: 17, fontWeight: '800' as const, color: COLORS.textPrimary },
  modalFieldLabel: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  typeChipRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  typeChip: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  typeChipSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  typeChipText: { fontSize: 11, fontWeight: '700' as const, color: COLORS.textSecondary },
  typeChipTextSelected: { color: COLORS.onPrimary },
});

import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Linking,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { SegmentedTabs } from '../../src/components/ui/SegmentedTabs';
import { StatusBadge } from '../../src/components/ui/StatusBadge';
import { DocumentCard } from '../../src/components/ui/DocumentCard';
import { AppButton } from '../../src/components/ui/AppButton';
import { ActionSheetModal } from '../../src/components/ui/ActionSheetModal';
import {
  ClientDetail,
  clientInitials,
  clientsService,
} from '../../src/services/clients.service';
import {
  caseStatusLabel,
  caseStatusVariant,
  formatCaseCurrency,
  formatCaseDate,
} from '../../src/services/cases.service';
import { getDocumentTypeBadge } from '../../src/services/documents.service';
import { paymentStatusVariant } from '../../src/services/payments.service';
import { printReport } from '../../src/utils/print';

export default function ClientProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [activeTab, setActiveTab] = useState('Overview');

  const [client, setClient] = useState<ClientDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [optionsVisible, setOptionsVisible] = useState(false);

  const loadClient = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (!id) {
        setError('No client selected');
        setIsLoading(false);
        return;
      }

      if (mode === 'initial') setIsLoading(true);
      setError(null);

      try {
        const res = await clientsService.get(id);
        setClient(res);
      } catch (err) {
        setClient(null);
        setError(err instanceof Error ? err.message : 'Unable to load client profile');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      void loadClient();
    }, [loadClient]),
  );

  const handleCall = () => {
    if (!client?.phone) return;
    Linking.openURL(`tel:${client.phone}`).catch(() => {
      Alert.alert('Call Client', `Dial ${client.phone}`);
    });
  };

  const handleWhatsApp = () => {
    if (!client?.phone) return;
    const cleanPhone = client.phone.replace(/[^0-9]/g, '');
    Linking.openURL(`https://wa.me/${cleanPhone}`).catch(() => {
      Alert.alert('WhatsApp', `Opening WhatsApp for ${client.phone}`);
    });
  };

  const handleEmail = () => {
    if (!client?.email) {
      Alert.alert('No Email', 'No email address saved for this client.');
      return;
    }
    Linking.openURL(`mailto:${client.email}`).catch(() => {
      Alert.alert('Email Client', `Composing to ${client.email}`);
    });
  };

  const confirmDelete = () => {
    if (!client) return;
    Alert.alert('Delete Client', `Delete ${client.name}? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await clientsService.remove(client.id);
            router.back();
          } catch (err) {
            Alert.alert(
              'Cannot Delete Client',
              err instanceof Error ? err.message : 'Unable to delete client',
            );
          }
        },
      },
    ]);
  };

  const handleMoreOptions = () => {
    if (!client) return;
    setOptionsVisible(true);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScreenHeader title="Client Profile" centeredTitle showBack />
          <View style={styles.stateCenter}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.stateText}>Loading client profile…</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !client) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <ScreenHeader title="Client Profile" centeredTitle showBack />
          <View style={styles.stateCenter}>
            <Ionicons name="alert-circle" size={38} color={colors.red} />
            <Text style={styles.stateTitle}>Could not load client</Text>
            <Text style={styles.stateText}>{error ?? 'Client not found'}</Text>
            <AppButton
              title="Retry"
              onPress={() => void loadClient()}
              variant="secondary"
              style={styles.retryBtn}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const activeCases = client.cases.filter((c) => c.status !== 'ARCHIVED');
  const currency = client.financialSummary?.currency ?? 'INR';

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader
          title="Client Profile"
          centeredTitle
          showBack
          rightAction={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <TouchableOpacity
                onPress={() =>
                  void printReport({
                    title: client.name,
                    subtitle: client.companyName || client.email || client.phone || 'Client Profile',
                    sections: [
                      {
                        heading: 'Contact & Details',
                        rows: [
                          { label: 'Phone', value: client.phone },
                          { label: 'Email', value: client.email },
                          { label: 'Company', value: client.companyName },
                          { label: 'Address', value: client.address },
                        ],
                        paragraphs: client.notes ? [client.notes] : undefined,
                      },
                      ...(client.cases && client.cases.length > 0
                        ? [
                            {
                              heading: 'Linked Cases',
                              table: {
                                headers: ['Case No', 'Title', 'Court', 'Status', 'Next Hearing'],
                                rows: client.cases.map((c) => [
                                  c.caseNumber,
                                  c.title,
                                  c.court,
                                  caseStatusLabel(c.status),
                                  formatCaseDate(c.nextHearingDate) ?? '-',
                                ]),
                              },
                            },
                          ]
                        : []),
                      ...(client.payments && client.payments.length > 0
                        ? [
                            {
                              heading: 'Payments',
                              table: {
                                headers: ['Invoice / Case', 'Amount', 'Status', 'Due Date'],
                                rows: client.payments.map((p) => [
                                  p.invoiceNumber || p.case?.title || 'Fee',
                                  formatCaseCurrency(p.amount),
                                  p.status,
                                  formatCaseDate(p.dueDate) ?? '-',
                                ]),
                              },
                            },
                          ]
                        : []),
                    ],
                  })
                }
                accessibilityLabel="Print Client Profile"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="print-outline" size={21} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleMoreOptions}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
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
              onRefresh={() => {
                setIsRefreshing(true);
                void loadClient('refresh');
              }}
              tintColor={colors.primary}
            />
          }
        >
          {/* Client Identity Block */}
          <View style={styles.profileHeader}>
            <AvatarCircle initials={clientInitials(client.name)} size={60} />
            <View style={styles.nameBlock}>
              <Text style={styles.clientName}>{client.name}</Text>
              {client.companyName ? (
                <Text style={styles.clientCompany}>{client.companyName}</Text>
              ) : null}
              {client.email ? <Text style={styles.clientMeta}>{client.email}</Text> : null}
              <Text style={styles.clientMeta}>{client.phone}</Text>
            </View>
          </View>

          {/* Quick Action Buttons */}
          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.actionBtn} onPress={handleCall} activeOpacity={0.7}>
              <Ionicons name="call-outline" size={16} color={colors.textPrimary} />
              <Text style={styles.actionBtnText}>Call</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtn}
              onPress={handleWhatsApp}
              activeOpacity={0.7}
            >
              <Ionicons name="chatbubble-outline" size={16} color={colors.textPrimary} />
              <Text style={styles.actionBtnText}>WhatsApp</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionBtn} onPress={handleEmail} activeOpacity={0.7}>
              <Ionicons name="mail-outline" size={16} color={colors.textPrimary} />
              <Text style={styles.actionBtnText}>Email</Text>
            </TouchableOpacity>
          </View>

          <SegmentedTabs
            tabs={['Overview', 'Cases', 'Payments', 'Documents']}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />

          {activeTab === 'Overview' && (
            <View>
              {(client.address || client.notes) && (
                <View style={styles.infoBox}>
                  {client.address ? (
                    <Text style={styles.infoRow}>Address: {client.address}</Text>
                  ) : null}
                  {client.notes ? <Text style={styles.infoRow}>Notes: {client.notes}</Text> : null}
                </View>
              )}

              <Text style={styles.sectionHeading}>Active Cases ({activeCases.length})</Text>
              {activeCases.length === 0 ? (
                <Text style={styles.emptyNote}>No active cases linked to this client yet.</Text>
              ) : (
                activeCases.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={styles.caseCard}
                    onPress={() => router.push(`/cases/${c.id}`)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.caseTopRow}>
                      <Text style={styles.caseTitle} numberOfLines={1}>
                        {c.title}
                      </Text>
                      <StatusBadge
                        label={caseStatusLabel(c.status)}
                        variant={caseStatusVariant(c.status)}
                      />
                    </View>
                    <Text style={styles.caseSubtitle} numberOfLines={1}>
                      {c.court} · Case No: {c.caseNumber}
                    </Text>
                  </TouchableOpacity>
                ))
              )}

              <Text style={[styles.sectionHeading, { marginTop: SPACING.lg }]}>
                Payment Summary
              </Text>
              <View style={styles.paymentsRow}>
                <View style={styles.paymentCard}>
                  <Text style={styles.paymentLabel}>Total Due</Text>
                  <Text style={[styles.paymentValue, { color: colors.red }]}>
                    {formatCaseCurrency(client.financialSummary?.totalDue ?? 0, currency)}
                  </Text>
                </View>

                <View style={styles.paymentCard}>
                  <Text style={styles.paymentLabel}>Total Paid</Text>
                  <Text style={[styles.paymentValue, { color: colors.green }]}>
                    {formatCaseCurrency(client.financialSummary?.totalPaid ?? 0, currency)}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {activeTab === 'Cases' && (
            <View>
              <Text style={styles.sectionHeading}>All Client Cases ({client.cases.length})</Text>
              {client.cases.length === 0 ? (
                <Text style={styles.emptyNote}>No cases found for this client.</Text>
              ) : (
                client.cases.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={styles.caseCard}
                    onPress={() => router.push(`/cases/${c.id}`)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.caseTopRow}>
                      <Text style={styles.caseTitle}>{c.title}</Text>
                      <StatusBadge
                        label={caseStatusLabel(c.status)}
                        variant={caseStatusVariant(c.status)}
                      />
                    </View>
                    <Text style={styles.caseSubtitle}>
                      {c.court} · {c.caseNumber}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}

          {activeTab === 'Payments' && (
            <View>
              <View style={styles.tabHeaderRow}>
                <Text style={styles.sectionHeading}>
                  Payment Invoices ({client.payments.length})
                </Text>
                <TouchableOpacity onPress={() => router.push(`/payments/new?clientId=${client.id}`)}>
                  <Text style={styles.linkText}>+ Add Invoice</Text>
                </TouchableOpacity>
              </View>
              {client.payments.length === 0 ? (
                <Text style={styles.emptyNote}>No invoices recorded for this client yet.</Text>
              ) : (
                client.payments.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={styles.invoiceCard}
                    onPress={() => router.push(`/payments/edit?id=${p.id}`)}
                  >
                    <View style={{ flex: 1, marginRight: SPACING.sm }}>
                      <Text style={styles.invoiceTitle}>{p.invoiceNumber || 'Invoice'}</Text>
                      <Text style={styles.invoiceSubtitle}>
                        {p.case?.title ?? 'General Retainer'}
                        {p.dueDate ? ` · Due ${formatCaseDate(p.dueDate)}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text
                        style={[
                          styles.paymentValue,
                          { color: p.status === 'PAID' ? colors.green : colors.red },
                        ]}
                      >
                        {formatCaseCurrency(p.amount, p.currency)}
                      </Text>
                      <StatusBadge label={p.status} variant={paymentStatusVariant(p.status)} />
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}

          {activeTab === 'Documents' && (
            <View>
              <View style={styles.tabHeaderRow}>
                <Text style={styles.sectionHeading}>
                  Client Documents ({client.documents.length})
                </Text>
                <TouchableOpacity onPress={() => router.push(`/documents/new?clientId=${client.id}`)}>
                  <Text style={styles.linkText}>+ Upload</Text>
                </TouchableOpacity>
              </View>
              {client.documents.length === 0 ? (
                <Text style={styles.emptyNote}>No documents uploaded for this client yet.</Text>
              ) : (
                client.documents.map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    title={doc.fileName}
                    subtitle={`${doc.category ?? 'Client Docs'} · ${formatCaseDate(doc.createdAt)}`}
                    type={getDocumentTypeBadge(doc.fileName, doc.mimeType)}
                    onPress={() => router.push(`/documents?clientId=${client.id}`)}
                  />
                ))
              )}
            </View>
          )}
        </ScrollView>

        <ActionSheetModal
          visible={optionsVisible}
          title="Client Options"
          subtitle={client.name}
          onClose={() => setOptionsVisible(false)}
          options={[
            {
              label: 'Edit Client Info',
              icon: 'create-outline',
              onPress: () => router.push(`/clients/edit?id=${client.id}`),
            },
            {
              label: 'Add New Case',
              icon: 'briefcase-outline',
              onPress: () => router.push('/cases/new'),
            },
            {
              label: 'Record Payment',
              icon: 'card-outline',
              onPress: () => router.push(`/payments/new?clientId=${client.id}`),
            },
            {
              label: 'Upload Document',
              icon: 'cloud-upload-outline',
              onPress: () => router.push(`/documents/new?clientId=${client.id}`),
            },
            {
              label: 'Delete Client',
              icon: 'trash-outline',
              destructive: true,
              onPress: confirmDelete,
            },
          ]}
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  scrollContent: { paddingBottom: SPACING.xxxl },
  profileHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
  },
  nameBlock: { marginLeft: SPACING.md, flex: 1 },
  clientName: {
    fontSize: 20,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  clientCompany: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.primary,
    marginBottom: 2,
  },
  clientMeta: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 18 },
  actionsRow: { flexDirection: 'row' as const, gap: SPACING.sm, marginBottom: SPACING.md },
  actionBtn: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
    gap: 6,
  },
  actionBtnText: { fontSize: 13, fontWeight: '600' as const, color: COLORS.textPrimary },
  infoBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    gap: 4,
  },
  infoRow: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19 },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  tabHeaderRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    marginBottom: SPACING.sm,
  },
  linkText: { fontSize: 13, fontWeight: '700' as const, color: COLORS.blue },
  emptyNote: { fontSize: 13, color: COLORS.textSecondary, marginBottom: SPACING.md },
  caseCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  caseTopRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    marginBottom: 4,
  },
  caseTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    flex: 1,
    marginRight: SPACING.sm,
  },
  caseSubtitle: { fontSize: 12, color: COLORS.textSecondary },
  paymentsRow: { flexDirection: 'row' as const, gap: SPACING.sm },
  paymentCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  paymentLabel: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 4 },
  paymentValue: { fontSize: 18, fontWeight: '800' as const },
  invoiceCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  invoiceTitle: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  invoiceSubtitle: { fontSize: 12, color: COLORS.textSecondary },
  stateCenter: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: SPACING.sm,
  },
  stateTitle: { fontSize: 16, fontWeight: '700' as const, color: COLORS.textPrimary },
  stateText: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center' as const },
  retryBtn: { marginTop: SPACING.sm, minWidth: 120 },
});

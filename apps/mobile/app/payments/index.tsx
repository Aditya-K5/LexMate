import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { StatusBadge } from '../../src/components/ui/StatusBadge';
import { FilterPills } from '../../src/components/ui/FilterPills';
import { SearchBar } from '../../src/components/ui/SearchBar';
import { AppButton } from '../../src/components/ui/AppButton';
import { AppTextInput } from '../../src/components/ui/AppTextInput';
import {
  PAYMENT_FILTERS,
  PAYMENT_FILTER_STATUS,
  PaymentFilter,
  PaymentItem,
  PaymentsSummary,
  paymentsService,
  paymentStatusVariant,
} from '../../src/services/payments.service';
import { formatCaseCurrency, formatCaseDate } from '../../src/services/cases.service';
import { usePrefsStore } from '../../src/stores/prefs.store';
import { printReport } from '../../src/utils/print';
import {
  clearPaymentPassword,
  hasPaymentPassword,
  setPaymentPassword,
  verifyPaymentPassword,
} from '../../src/utils/payment-lock';

export default function PaymentsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const defaultCurrency = usePrefsStore((s) => s.currency);
  const [selectedFilter, setSelectedFilter] = useState<PaymentFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [summary, setSummary] = useState<PaymentsSummary>({
    totalAmount: 0,
    totalCollected: 0,
    totalPending: 0,
    overdueCount: 0,
    currency: defaultCurrency,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockChecked, setLockChecked] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadPayments = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial' && !hasLoadedRef.current) setIsLoading(true);
      setError(null);

      try {
        const status =
          selectedFilter === 'All' ? undefined : PAYMENT_FILTER_STATUS[selectedFilter];
        const res = await paymentsService.list({
          search: debouncedSearch || undefined,
          status,
          limit: 50,
        });
        setPayments(res.data ?? []);
        if (res.summary) setSummary(res.summary);
        hasLoadedRef.current = true;
      } catch (err) {
        setPayments([]);
        setError(err instanceof Error ? err.message : 'Unable to load payments');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [debouncedSearch, selectedFilter],
  );

  useEffect(() => {
    let active = true;
    void hasPaymentPassword().then((exists) => {
      if (!active) return;
      setHasPassword(exists);
      setIsUnlocked(!exists);
      setLockChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (lockChecked && isUnlocked) {
        void loadPayments();
      }
    }, [loadPayments, lockChecked, isUnlocked]),
  );

  const handleUnlock = async () => {
    setUnlockError(null);
    const valid = await verifyPaymentPassword(unlockInput);
    if (!valid) {
      setUnlockError('Incorrect password. Please try again.');
      return;
    }
    setUnlockInput('');
    setIsUnlocked(true);
  };

  const openPasswordModal = () => {
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setModalError(null);
    setPasswordModalVisible(true);
  };

  const handleSavePassword = async () => {
    setModalError(null);
    if (hasPassword) {
      const valid = await verifyPaymentPassword(currentPasswordInput);
      if (!valid) {
        setModalError('Current password is incorrect.');
        return;
      }
    }
    if (newPasswordInput.trim().length < 4) {
      setModalError('Password must be at least 4 characters.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setModalError('Passwords do not match.');
      return;
    }
    await setPaymentPassword(newPasswordInput);
    setHasPassword(true);
    setIsUnlocked(true);
    setPasswordModalVisible(false);
    Alert.alert('Saved', 'Payments & Billing password has been updated.');
  };

  const handleRemovePassword = async () => {
    setModalError(null);
    const valid = await verifyPaymentPassword(currentPasswordInput);
    if (!valid) {
      setModalError('Enter your current password to remove the lock.');
      return;
    }
    await clearPaymentPassword();
    setHasPassword(false);
    setIsUnlocked(true);
    setPasswordModalVisible(false);
    Alert.alert('Removed', 'Payments & Billing password lock has been removed.');
  };

  const handleFilterSelect = (option: string) => {
    if ((PAYMENT_FILTERS as readonly string[]).includes(option)) {
      setSelectedFilter(option as PaymentFilter);
    }
  };

  const handleInvoicePress = (item: PaymentItem) => {
    const remaining = Math.max(item.amount - item.paidAmount, 0);
    if (remaining <= 0 || item.status === 'PAID') {
      router.push(`/payments/edit?id=${item.id}`);
      return;
    }

    Alert.alert(
      item.invoiceNumber || 'Invoice',
      `Remaining balance: ${formatCaseCurrency(remaining, item.currency)}`,
      [
        {
          text: 'Mark Fully Paid',
          onPress: async () => {
            try {
              await paymentsService.recordPayment(item.id, remaining);
              void loadPayments('refresh');
            } catch (err) {
              Alert.alert('Error', err instanceof Error ? err.message : 'Could not record payment');
            }
          },
        },
        {
          text: 'Edit Invoice',
          onPress: () => router.push(`/payments/edit?id=${item.id}`),
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateText}>Loading invoices…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load payments</Text>
          <Text style={styles.stateText}>{error}</Text>
          <AppButton
            title="Retry"
            onPress={() => void loadPayments()}
            variant="secondary"
            style={styles.retryBtn}
          />
        </View>
      );
    }

    if (payments.length === 0) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="card-outline" size={40} color={colors.textMuted} />
          <Text style={styles.stateTitle}>No invoices found</Text>
          <Text style={styles.stateText}>
            Create a retainer or legal fee invoice to track collections.
          </Text>
          <AppButton
            title="New Invoice"
            onPress={() => router.push('/payments/new')}
            style={styles.retryBtn}
          />
        </View>
      );
    }

    return payments.map((p) => (
      <TouchableOpacity
        key={p.id}
        style={styles.paymentCard}
        onPress={() => handleInvoicePress(p)}
        activeOpacity={0.7}
      >
        <View style={styles.paymentLeft}>
          <Text style={styles.invoiceNumber}>{p.invoiceNumber || 'Invoice'}</Text>
          <Text style={styles.clientCase} numberOfLines={1}>
            {p.client.name}
            {p.case ? ` · ${p.case.title}` : ''}
          </Text>
          <Text style={styles.paymentDate}>
            {p.status === 'PAID' && p.paidAt
              ? `Paid ${formatCaseDate(p.paidAt)}`
              : p.dueDate
                ? `Due ${formatCaseDate(p.dueDate)}`
                : `Created ${formatCaseDate(p.createdAt)}`}
            {p.paidAmount > 0 && p.status !== 'PAID'
              ? ` · Paid ${formatCaseCurrency(p.paidAmount, p.currency)}`
              : ''}
          </Text>
        </View>
        <View style={styles.paymentRight}>
          <Text
            style={[
              styles.amount,
              { color: p.status === 'PAID' ? colors.green : colors.red },
            ]}
          >
            {formatCaseCurrency(p.amount, p.currency)}
          </Text>
          <StatusBadge label={p.status} variant={paymentStatusVariant(p.status)} />
        </View>
      </TouchableOpacity>
    ));
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader
          title="Payments & Billing"
          centeredTitle
          showBack
          rightAction={
            isUnlocked ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <TouchableOpacity
                  onPress={openPasswordModal}
                  accessibilityLabel="Payments Password Lock"
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons
                    name={hasPassword ? 'lock-closed-outline' : 'lock-open-outline'}
                    size={21}
                    color={hasPassword ? colors.primary : colors.textPrimary}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    void printReport({
                      title: 'Payments & Billing Report',
                      subtitle: `Filter: ${selectedFilter}${debouncedSearch ? ` · Search: "${debouncedSearch}"` : ''}`,
                      sections: [
                        {
                          heading: 'Summary',
                          rows: [
                            { label: 'Total Billed', value: formatCaseCurrency(summary.totalAmount) },
                            { label: 'Collected', value: formatCaseCurrency(summary.totalCollected) },
                            { label: 'Pending', value: formatCaseCurrency(summary.totalPending) },
                            { label: 'Overdue Items', value: String(summary.overdueCount) },
                          ],
                        },
                        {
                          heading: `Payments (${payments.length})`,
                          table: {
                            headers: ['Client', 'Invoice / Case', 'Amount', 'Status', 'Due Date'],
                            rows: payments.map((p) => [
                              p.client?.name || '-',
                              p.invoiceNumber || p.case?.title || 'Legal Fee',
                              formatCaseCurrency(p.amount),
                              p.status,
                              formatCaseDate(p.dueDate) ?? '-',
                            ]),
                          },
                        },
                      ],
                    })
                  }
                  accessibilityLabel="Print Payments Report"
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="print-outline" size={21} color={colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => router.push('/payments/new')}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="add" size={24} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            ) : undefined
          }
        />

        {!lockChecked ? (
          <View style={styles.stateContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : !isUnlocked ? (
          <View style={styles.lockContainer}>
            <View style={styles.lockCard}>
              <Ionicons name="lock-closed" size={36} color={colors.primary} />
              <Text style={styles.lockTitle}>Payments & Billing Locked</Text>
              <Text style={styles.lockSubtitle}>
                Enter your billing password to view retainers, invoices, and fee summaries.
              </Text>
              <AppTextInput
                label="Password"
                value={unlockInput}
                onChangeText={(text) => {
                  setUnlockInput(text);
                  if (unlockError) setUnlockError(null);
                }}
                placeholder="Enter billing password"
                isPassword
                autoCapitalize="none"
                error={unlockError ?? undefined}
                onSubmitEditing={() => void handleUnlock()}
              />
              <View style={{ width: '100%' }}>
                <AppButton title="Unlock" onPress={() => void handleUnlock()} />
              </View>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.summaryRow}>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Pending Fee</Text>
                <Text style={[styles.statValue, { color: colors.red }]}>
                  {formatCaseCurrency(summary.totalPending, summary.currency)}
                </Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Collected</Text>
                <Text style={[styles.statValue, { color: colors.green }]}>
                  {formatCaseCurrency(summary.totalCollected, summary.currency)}
                </Text>
              </View>
            </View>

            <SearchBar
              placeholder="Search invoices, clients, cases..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              onClear={() => setSearchQuery('')}
            />

            <FilterPills
              options={PAYMENT_FILTERS}
              selected={selectedFilter}
              onSelect={handleFilterSelect}
            />

            <Text style={styles.sectionTitle}>Invoices</Text>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl
                  refreshing={isRefreshing}
                  onRefresh={() => {
                    setIsRefreshing(true);
                    void loadPayments('refresh');
                  }}
                  tintColor={colors.primary}
                />
              }
            >
              {renderBody()}
            </ScrollView>
          </>
        )}

        <Modal
          visible={passwordModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setPasswordModalVisible(false)}
        >
          <Pressable style={styles.modalOverlay} onPress={() => setPasswordModalVisible(false)}>
            <Pressable style={styles.modalCard} onPress={() => undefined}>
              <Text style={styles.modalTitle}>
                {hasPassword ? 'Update Billing Password' : 'Set Billing Password'}
              </Text>
              <Text style={styles.modalSubtitle}>
                Protect Payments & Billing with a dedicated password.
              </Text>
              {hasPassword && (
                <AppTextInput
                  label="Current Password"
                  value={currentPasswordInput}
                  onChangeText={setCurrentPasswordInput}
                  placeholder="Enter current password"
                  isPassword
                  autoCapitalize="none"
                />
              )}
              <AppTextInput
                label="New Password"
                value={newPasswordInput}
                onChangeText={setNewPasswordInput}
                placeholder="Minimum 4 characters"
                isPassword
                autoCapitalize="none"
              />
              <AppTextInput
                label="Confirm Password"
                value={confirmPasswordInput}
                onChangeText={setConfirmPasswordInput}
                placeholder="Re-enter new password"
                isPassword
                autoCapitalize="none"
                error={modalError ?? undefined}
              />
              <View style={styles.modalActions}>
                <AppButton
                  title={hasPassword ? 'Update Password' : 'Set Password'}
                  onPress={() => void handleSavePassword()}
                />
                {hasPassword && (
                  <AppButton
                    title="Remove Password Lock"
                    variant="outline"
                    textStyle={{ color: colors.red }}
                    onPress={() => void handleRemovePassword()}
                  />
                )}
                <AppButton
                  title="Cancel"
                  variant="outline"
                  onPress={() => setPasswordModalVisible(false)}
                />
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  summaryRow: { flexDirection: 'row' as const, gap: SPACING.sm, marginBottom: SPACING.sm },
  statCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  statLabel: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 4 },
  statValue: { fontSize: 20, fontWeight: '800' as const },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  listContent: { paddingBottom: SPACING.xxl, flexGrow: 1 },
  paymentCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  paymentLeft: { flex: 1, marginRight: SPACING.sm },
  invoiceNumber: { fontSize: 14, fontWeight: '700' as const, color: COLORS.textPrimary, marginBottom: 2 },
  clientCase: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 2 },
  paymentDate: { fontSize: 11, color: COLORS.textMuted },
  paymentRight: { alignItems: 'flex-end' as const, gap: 4 },
  amount: { fontSize: 16, fontWeight: '800' as const },
  stateContainer: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: SPACING.xxxl * 1.5,
    gap: SPACING.sm,
  },
  stateTitle: { fontSize: 16, fontWeight: '700' as const, color: COLORS.textPrimary },
  stateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  retryBtn: { marginTop: SPACING.sm, minWidth: 140 },
  lockContainer: {
    flex: 1,
    justifyContent: 'center' as const,
    paddingBottom: SPACING.xxxl,
  },
  lockCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: 'center' as const,
    gap: SPACING.sm,
  },
  lockTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginTop: SPACING.xs,
  },
  lockSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    marginBottom: SPACING.sm,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center' as const,
    padding: SPACING.lg,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
  modalActions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});

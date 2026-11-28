import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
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

export default function PaymentsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [selectedFilter, setSelectedFilter] = useState<PaymentFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [summary, setSummary] = useState<PaymentsSummary>({
    totalAmount: 0,
    totalCollected: 0,
    totalPending: 0,
    overdueCount: 0,
    currency: 'INR',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadPayments = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial') setIsLoading(true);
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

  useFocusEffect(
    useCallback(() => {
      void loadPayments();
    }, [loadPayments]),
  );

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
            <TouchableOpacity
              onPress={() => router.push('/payments/new')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="add" size={24} color={colors.textPrimary} />
            </TouchableOpacity>
          }
        />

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
});

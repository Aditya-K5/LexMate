import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, ActivityIndicator, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { PaymentForm, PaymentFormValues } from '../../src/components/forms/PaymentForm';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { PaymentItem, paymentsService } from '../../src/services/payments.service';

export default function EditPaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [payment, setPayment] = useState<PaymentItem | null>(null);
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!id) {
        setErrorMessage('Invoice ID is missing');
        setIsLoading(false);
        return;
      }
      try {
        const [p, c] = await Promise.all([
          paymentsService.get(id),
          casesService.list({ limit: 50 }),
        ]);
        setPayment(p);
        setCases(c.data ?? []);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load invoice');
      } finally {
        setIsLoading(false);
      }
    };
    void load();
  }, [id]);

  const handleSubmit = useCallback(
    async (values: PaymentFormValues) => {
      if (!id) return;
      setSubmitting(true);
      setErrorMessage(null);

      try {
        await paymentsService.update(id, {
          caseId: values.caseId || null,
          invoiceNumber: values.invoiceNumber.trim() || null,
          amount: Number(values.amount),
          paidAmount: Number(values.paidAmount || '0'),
          currency: values.currency.trim() || 'INR',
          status: values.status,
          dueDate: values.dueDate.trim() || null,
        });
        router.back();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to update invoice');
        setSubmitting(false);
      }
    },
    [id, router],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Edit Invoice" showBack />
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Loading invoice…</Text>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {payment && (
              <PaymentForm
                mode="edit"
                initialValues={{
                  clientId: payment.clientId,
                  caseId: payment.caseId ?? '',
                  invoiceNumber: payment.invoiceNumber ?? '',
                  amount: String(payment.amount),
                  paidAmount: String(payment.paidAmount),
                  currency: payment.currency,
                  status: payment.status,
                  dueDate: payment.dueDate ? payment.dueDate.slice(0, 10) : '',
                }}
                clients={[]}
                cases={cases}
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

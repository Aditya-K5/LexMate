import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { PaymentForm, PaymentFormValues } from '../../src/components/forms/PaymentForm';
import { ClientListItem, clientsService } from '../../src/services/clients.service';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { paymentsService } from '../../src/services/payments.service';
import { usePrefsStore } from '../../src/stores/prefs.store';

export default function NewPaymentScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const defaultCurrency = usePrefsStore((s) => s.currency);
  const { clientId, caseId } = useLocalSearchParams<{ clientId?: string; caseId?: string }>();
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadRefs = async () => {
      try {
        const [clientsRes, casesRes] = await Promise.all([
          clientsService.list({ limit: 50 }),
          casesService.list({ limit: 50 }),
        ]);
        setClients(clientsRes.data ?? []);
        setCases(casesRes.data ?? []);
      } catch {
        // Optional pickers
      }
    };
    void loadRefs();
  }, []);

  const handleSubmit = useCallback(
    async (values: PaymentFormValues) => {
      setSubmitting(true);
      setErrorMessage(null);

      try {
        await paymentsService.create({
          clientId: values.clientId,
          caseId: values.caseId || undefined,
          invoiceNumber: values.invoiceNumber.trim() || undefined,
          amount: Number(values.amount),
          paidAmount: Number(values.paidAmount || '0'),
          currency: values.currency.trim() || defaultCurrency || 'INR',
          dueDate: values.dueDate.trim() || undefined,
        });
        router.back();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to create invoice');
        setSubmitting(false);
      }
    },
    [defaultCurrency, router],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="New Invoice" showBack />
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <PaymentForm
            mode="create"
            initialValues={{
              clientId: clientId ?? '',
              caseId: caseId ?? '',
              currency: defaultCurrency,
            }}
            clients={clients}
            cases={cases}
            submitting={submitting}
            errorMessage={errorMessage}
            submitLabel="Create Invoice"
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

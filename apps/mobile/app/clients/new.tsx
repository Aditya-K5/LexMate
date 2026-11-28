import React, { useCallback, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { ClientForm, ClientFormValues } from '../../src/components/forms/ClientForm';
import { clientsService } from '../../src/services/clients.service';

export default function NewClientScreen() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = useCallback(
    async (values: ClientFormValues) => {
      setSubmitting(true);
      setErrorMessage(null);

      try {
        const created = await clientsService.create({
          name: values.name.trim(),
          phone: values.phone.trim(),
          email: values.email.trim() || undefined,
          companyName: values.companyName.trim() || undefined,
          address: values.address.trim() || undefined,
          notes: values.notes.trim() || undefined,
        });
        router.replace(`/clients/${created.id}`);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to create client. Please try again.',
        );
        setSubmitting(false);
      }
    },
    [router],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="New Client" showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <ClientForm
            submitting={submitting}
            errorMessage={errorMessage}
            submitLabel="Create Client"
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

import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, ActivityIndicator, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { ClientForm, ClientFormValues } from '../../src/components/forms/ClientForm';
import { ClientDetail, clientsService } from '../../src/services/clients.service';

export default function EditClientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [client, setClient] = useState<ClientDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!id) {
        setErrorMessage('Client ID is missing');
        setIsLoading(false);
        return;
      }
      try {
        const res = await clientsService.get(id);
        setClient(res);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load client');
      } finally {
        setIsLoading(false);
      }
    };
    void load();
  }, [id]);

  const handleSubmit = useCallback(
    async (values: ClientFormValues) => {
      if (!id) return;
      setSubmitting(true);
      setErrorMessage(null);

      try {
        await clientsService.update(id, {
          name: values.name.trim(),
          phone: values.phone.trim(),
          email: values.email.trim() || null,
          companyName: values.companyName.trim() || null,
          address: values.address.trim() || null,
          notes: values.notes.trim() || null,
        });
        router.back();
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to update client. Please try again.',
        );
        setSubmitting(false);
      }
    },
    [id, router],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Edit Client" showBack />

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Loading client…</Text>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {client && (
              <ClientForm
                initialValues={{
                  name: client.name,
                  phone: client.phone,
                  email: client.email ?? '',
                  companyName: client.companyName ?? '',
                  address: client.address ?? '',
                  notes: client.notes ?? '',
                }}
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

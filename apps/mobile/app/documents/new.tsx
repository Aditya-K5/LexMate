import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../src/theme/tokens';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AppTextInput } from '../../src/components/ui/AppTextInput';
import { AppButton } from '../../src/components/ui/AppButton';
import { FilterPills } from '../../src/components/ui/FilterPills';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { ClientListItem, clientsService } from '../../src/services/clients.service';
import { documentsService, formatFileSize } from '../../src/services/documents.service';

const UPLOAD_CATEGORIES = ['Case Files', 'Client Docs', 'Templates'] as const;

export default function UploadDocumentScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ caseId?: string; clientId?: string }>();
  const [selectedFile, setSelectedFile] = useState<{
    uri: string;
    name: string;
    mimeType?: string;
    size?: number;
  } | null>(null);
  const [category, setCategory] = useState<string>(
    params.clientId && !params.caseId ? 'Client Docs' : 'Case Files',
  );
  const [caseId, setCaseId] = useState<string>(params.caseId ?? '');
  const [clientId, setClientId] = useState<string>(params.clientId ?? '');
  const [summary, setSummary] = useState('');
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadRefs = async () => {
      try {
        const [casesRes, clientsRes] = await Promise.all([
          casesService.list({ limit: 50 }),
          clientsService.list({ limit: 50 }),
        ]);
        setCases(casesRes.data ?? []);
        setClients(clientsRes.data ?? []);
      } catch {
        // Optional references
      }
    };
    void loadRefs();
  }, []);

  const pickFile = async () => {
    setErrorMessage(null);
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (!result.canceled && result.assets && result.assets[0]) {
      const asset = result.assets[0];
      setSelectedFile({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
      });
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setErrorMessage('Please select a document file to upload.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await documentsService.upload({
        file: selectedFile,
        category,
        caseId: caseId || undefined,
        clientId: clientId || undefined,
        summary: summary.trim() || undefined,
      });
      router.back();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to upload document. Please try again.',
      );
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Upload Document" showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          {errorMessage && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={16} color={COLORS.red} />
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          )}

          <TouchableOpacity style={styles.pickerBox} onPress={() => void pickFile()} activeOpacity={0.7}>
            <Ionicons name="cloud-upload-outline" size={32} color={COLORS.blue} />
            <Text style={styles.pickerTitle}>
              {selectedFile ? selectedFile.name : 'Tap to Choose File'}
            </Text>
            <Text style={styles.pickerSub}>
              {selectedFile
                ? `${formatFileSize(selectedFile.size ?? 0)} · Tap to change`
                : 'PDF, DOCX, Images, TXT, ZIP (Max 25 MB)'}
            </Text>
          </TouchableOpacity>

          <Text style={styles.label}>Category</Text>
          <FilterPills options={UPLOAD_CATEGORIES} selected={category} onSelect={setCategory} />

          {cases.length > 0 && (
            <View style={styles.sectionBlock}>
              <Text style={styles.label}>Link to Case (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                <TouchableOpacity
                  style={[styles.chip, !caseId && styles.chipSelected]}
                  onPress={() => setCaseId('')}
                >
                  <Text style={[styles.chipText, !caseId && styles.chipTextSelected]}>None</Text>
                </TouchableOpacity>
                {cases.map((c) => {
                  const selected = c.id === caseId;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => setCaseId(c.id)}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {c.title}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {clients.length > 0 && (
            <View style={styles.sectionBlock}>
              <Text style={styles.label}>Link to Client (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                <TouchableOpacity
                  style={[styles.chip, !clientId && styles.chipSelected]}
                  onPress={() => setClientId('')}
                >
                  <Text style={[styles.chipText, !clientId && styles.chipTextSelected]}>None</Text>
                </TouchableOpacity>
                {clients.map((c) => {
                  const selected = c.id === clientId;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => setClientId(c.id)}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {c.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          <AppTextInput
            label="Summary / Notes (optional)"
            placeholder="Brief description of document contents..."
            value={summary}
            onChangeText={setSummary}
            multiline
            numberOfLines={3}
            style={styles.multiline}
          />

          <AppButton
            title="Upload Document"
            onPress={() => void handleUpload()}
            loading={submitting}
            style={styles.submitButton}
          />
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  scrollContent: { paddingBottom: SPACING.xxxl },
  pickerBox: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.blue,
    backgroundColor: COLORS.blueLight,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
    gap: 6,
  },
  pickerTitle: { fontSize: 15, fontWeight: '700', color: COLORS.textPrimary, textAlign: 'center' },
  pickerSub: { fontSize: 12, color: COLORS.textSecondary, textAlign: 'center' },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  sectionBlock: { marginTop: SPACING.xs },
  chipRow: { marginBottom: SPACING.md },
  chip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginRight: SPACING.sm,
  },
  chipSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.textPrimary },
  chipTextSelected: { color: COLORS.textInverse },
  multiline: { minHeight: 72, textAlignVertical: 'top', paddingTop: SPACING.md },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.redLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorBannerText: { flex: 1, fontSize: 13, color: COLORS.redDark, fontWeight: '600' },
  submitButton: { marginTop: SPACING.md },
});

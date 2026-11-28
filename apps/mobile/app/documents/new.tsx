import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AppTextInput } from '../../src/components/ui/AppTextInput';
import { AppButton } from '../../src/components/ui/AppButton';
import { FilterPills } from '../../src/components/ui/FilterPills';
import { CaseListItem, casesService } from '../../src/services/cases.service';
import { ClientListItem, clientsService } from '../../src/services/clients.service';
import { documentsService, formatFileSize } from '../../src/services/documents.service';

const UPLOAD_CATEGORIES = ['Case Files', 'Client Docs', 'Templates'] as const;

interface CapturedPhoto {
  uri: string;
  base64?: string | null;
  width?: number;
  height?: number;
  fileSize?: number;
}

const buildDefaultScanName = () => {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(
    2,
    '0',
  )}`;
  return `Scan_${stamp}`;
};

export default function UploadDocumentScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ caseId?: string; clientId?: string; capture?: string }>();

  const [selectedFile, setSelectedFile] = useState<{
    uri: string;
    name: string;
    mimeType?: string;
    size?: number;
  } | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [saveAsPdf, setSaveAsPdf] = useState(false);
  const [docName, setDocName] = useState(buildDefaultScanName);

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
  const autoLaunchedRef = useRef(false);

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

  const captureWithCamera = useCallback(async () => {
    setErrorMessage(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'Please allow camera permission in device settings to capture document photos.',
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.78,
        base64: true,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        setSelectedFile(null);
        setCapturedPhotos((prev) => {
          const next = [
            ...prev,
            {
              uri: asset.uri,
              base64: asset.base64,
              width: asset.width,
              height: asset.height,
              fileSize: asset.fileSize,
            },
          ];
          // Multiple pages automatically switch output mode to multi-page PDF
          if (next.length > 1) {
            setSaveAsPdf(true);
          }
          return next;
        });
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to open device camera. Try choosing an image file instead.',
      );
    }
  }, []);

  useEffect(() => {
    if (params.capture === 'camera' && !autoLaunchedRef.current) {
      autoLaunchedRef.current = true;
      void captureWithCamera();
    }
  }, [params.capture, captureWithCamera]);

  const pickFile = async () => {
    setErrorMessage(null);
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (!result.canceled && result.assets && result.assets[0]) {
      const asset = result.assets[0];
      setCapturedPhotos([]);
      setSelectedFile({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
      });
    }
  };

  const removePhoto = (index: number) => {
    setCapturedPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleUpload = async () => {
    if (!selectedFile && capturedPhotos.length === 0) {
      setErrorMessage('Please click a document photo with Camera or choose a file.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      let fileToSave = selectedFile;

      if (capturedPhotos.length > 0) {
        const mustMakePdf = saveAsPdf || capturedPhotos.length > 1;
        if (mustMakePdf) {
          fileToSave = await documentsService.createPdfFromPhotos(capturedPhotos, docName);
        } else {
          const photo = capturedPhotos[0];
          const cleanBase =
            docName.replace(/\.(pdf|jpe?g|png|webp)$/i, '').trim() || buildDefaultScanName();
          fileToSave = {
            uri: photo.uri,
            name: `${cleanBase}.jpg`,
            mimeType: 'image/jpeg',
            size: photo.fileSize,
          };
        }
      }

      if (!fileToSave) {
        throw new Error('No document selected');
      }

      await documentsService.upload({
        file: fileToSave,
        category,
        caseId: caseId || undefined,
        clientId: clientId || undefined,
        summary: summary.trim() || undefined,
      });
      router.back();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save document. Please try again.',
      );
      setSubmitting(false);
    }
  };

  const isMultiPhoto = capturedPhotos.length > 1;
  const effectivePdfMode = saveAsPdf || isMultiPhoto;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader title="Add Document" showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          {errorMessage && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={16} color={colors.red} />
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          )}

          {/* Source Action Cards: Camera Scan vs File Picker */}
          <View style={styles.sourceRow}>
            <TouchableOpacity
              style={[styles.sourceCard, capturedPhotos.length > 0 && styles.sourceCardActive]}
              onPress={() => void captureWithCamera()}
              activeOpacity={0.75}
            >
              <Ionicons name="camera-outline" size={28} color={colors.blue} />
              <Text style={styles.sourceTitle}>Scan Photo</Text>
              <Text style={styles.sourceSub}>Camera · Image or PDF</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sourceCard, selectedFile && styles.sourceCardActive]}
              onPress={() => void pickFile()}
              activeOpacity={0.75}
            >
              <Ionicons name="cloud-upload-outline" size={28} color={colors.primary} />
              <Text style={styles.sourceTitle}>Choose File</Text>
              <Text style={styles.sourceSub}>
                {selectedFile ? `${formatFileSize(selectedFile.size ?? 0)}` : 'PDF, DOC, Image'}
              </Text>
            </TouchableOpacity>
          </View>

          {selectedFile && (
            <View style={styles.selectedFileCard}>
              <Ionicons name="document-text-outline" size={20} color={colors.blue} />
              <View style={{ flex: 1 }}>
                <Text style={styles.selectedFileName} numberOfLines={1}>
                  {selectedFile.name}
                </Text>
                <Text style={styles.selectedFileMeta}>
                  {formatFileSize(selectedFile.size ?? 0)}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedFile(null)}>
                <Ionicons name="close-circle" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          )}

          {/* Camera Scan Preview & Output Mode (Single Image vs PDF) */}
          {capturedPhotos.length > 0 && (
            <View style={styles.scanSection}>
              <View style={styles.scanHeader}>
                <Text style={styles.label}>
                  Captured Pages ({capturedPhotos.length})
                </Text>
                <TouchableOpacity
                  style={styles.addPageBtn}
                  onPress={() => void captureWithCamera()}
                  activeOpacity={0.75}
                >
                  <Ionicons name="add-circle-outline" size={16} color={colors.blue} />
                  <Text style={styles.addPageText}>Add Page</Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbRow}
              >
                {capturedPhotos.map((photo, idx) => (
                  <View key={`${photo.uri}_${idx}`} style={styles.thumbWrapper}>
                    <Image source={{ uri: photo.uri }} style={styles.thumbImage} />
                    <View style={styles.pageBadge}>
                      <Text style={styles.pageBadgeText}>P{idx + 1}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.removeThumbBtn}
                      onPress={() => removePhoto(idx)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Ionicons name="close-circle" size={20} color={colors.red} />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>

              <Text style={[styles.label, { marginTop: SPACING.sm }]}>Save Format</Text>
              <View style={styles.formatRow}>
                <TouchableOpacity
                  style={[
                    styles.formatBtn,
                    !effectivePdfMode && styles.formatBtnSelected,
                    isMultiPhoto && styles.formatBtnDisabled,
                  ]}
                  onPress={() => {
                    if (isMultiPhoto) {
                      Alert.alert(
                        'Multi-Page PDF',
                        'Multiple captured pages are combined into a single PDF document. Remove extra pages to save a single image.',
                      );
                      return;
                    }
                    setSaveAsPdf(false);
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name="image-outline"
                    size={16}
                    color={!effectivePdfMode ? colors.onPrimary : colors.textPrimary}
                  />
                  <Text
                    style={[
                      styles.formatText,
                      !effectivePdfMode && styles.formatTextSelected,
                    ]}
                  >
                    Single Image (.jpg)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.formatBtn, effectivePdfMode && styles.formatBtnSelected]}
                  onPress={() => setSaveAsPdf(true)}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name="document-outline"
                    size={16}
                    color={effectivePdfMode ? colors.onPrimary : colors.textPrimary}
                  />
                  <Text
                    style={[styles.formatText, effectivePdfMode && styles.formatTextSelected]}
                  >
                    Create PDF (.pdf)
                  </Text>
                </TouchableOpacity>
              </View>

              <AppTextInput
                label="Document Name"
                placeholder="e.g. Vakalatnama_Scan"
                value={docName}
                onChangeText={setDocName}
              />
            </View>
          )}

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
            title={
              capturedPhotos.length > 0
                ? effectivePdfMode
                  ? `Create PDF & Save (${capturedPhotos.length} page${capturedPhotos.length > 1 ? 's' : ''})`
                  : 'Save Photo Document'
                : 'Upload Document'
            }
            onPress={() => void handleUpload()}
            loading={submitting}
            style={styles.submitButton}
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
  sourceRow: {
    flexDirection: 'row' as const,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  sourceCard: {
    flex: 1,
    borderWidth: 1.5,
    borderStyle: 'dashed' as const,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 4,
  },
  sourceCardActive: {
    borderColor: COLORS.blue,
    backgroundColor: COLORS.blueLight,
  },
  sourceTitle: { fontSize: 14, fontWeight: '700' as const, color: COLORS.textPrimary },
  sourceSub: { fontSize: 11, color: COLORS.textSecondary, textAlign: 'center' as const },
  selectedFileCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  selectedFileName: { fontSize: 13, fontWeight: '700' as const, color: COLORS.textPrimary },
  selectedFileMeta: { fontSize: 11, color: COLORS.textSecondary, marginTop: 2 },
  scanSection: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  scanHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: SPACING.xs,
  },
  addPageBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.blueLight,
  },
  addPageText: { fontSize: 12, fontWeight: '700' as const, color: COLORS.blue },
  thumbRow: { gap: SPACING.sm, paddingVertical: SPACING.xs },
  thumbWrapper: { position: 'relative' as const },
  thumbImage: {
    width: 84,
    height: 112,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSubtle,
  },
  pageBadge: {
    position: 'absolute' as const,
    left: 4,
    bottom: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderRadius: RADIUS.xs,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  pageBadgeText: { fontSize: 10, fontWeight: '700' as const, color: COLORS.textInverse },
  removeThumbBtn: {
    position: 'absolute' as const,
    top: -6,
    right: -6,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.full,
  },
  formatRow: {
    flexDirection: 'row' as const,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  formatBtn: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  formatBtnSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  formatBtnDisabled: {
    opacity: 0.45,
  },
  formatText: { fontSize: 12, fontWeight: '600' as const, color: COLORS.textPrimary },
  formatTextSelected: { color: COLORS.onPrimary },
  label: {
    fontSize: 13,
    fontWeight: '600' as const,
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
  chipText: { fontSize: 12, fontWeight: '600' as const, color: COLORS.textPrimary },
  chipTextSelected: { color: COLORS.onPrimary },
  multiline: { minHeight: 72, textAlignVertical: 'top' as const, paddingTop: SPACING.md },
  errorBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.sm,
    backgroundColor: COLORS.redLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorBannerText: { flex: 1, fontSize: 13, color: COLORS.redDark, fontWeight: '600' as const },
  submitButton: { marginTop: SPACING.md },
});

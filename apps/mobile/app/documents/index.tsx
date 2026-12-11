import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { localDb } from '../../src/lib/local-storage';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { FilterPills } from '../../src/components/ui/FilterPills';
import { DocumentCard } from '../../src/components/ui/DocumentCard';
import { SearchBar } from '../../src/components/ui/SearchBar';
import { AppButton } from '../../src/components/ui/AppButton';
import { ActionSheetModal } from '../../src/components/ui/ActionSheetModal';
import {
  DOCUMENT_CATEGORIES,
  DocumentItem,
  documentsService,
  formatFileSize,
  getDocumentTypeBadge,
} from '../../src/services/documents.service';
import { formatCaseDate } from '../../src/services/cases.service';
import { printReport } from '../../src/utils/print';

export default function DocumentsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { caseId, clientId } = useLocalSearchParams<{ caseId?: string; clientId?: string }>();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadDocuments = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial' && !hasLoadedRef.current) setIsLoading(true);
      setError(null);

      try {
        const res = await documentsService.list({
          search: debouncedSearch || undefined,
          category: selectedCategory === 'All' ? undefined : selectedCategory,
          caseId,
          clientId,
          limit: 50,
        });
        setDocs(res.data ?? []);
        hasLoadedRef.current = true;
      } catch (err) {
        setDocs([]);
        setError(err instanceof Error ? err.message : 'Unable to load documents');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [debouncedSearch, selectedCategory, caseId, clientId],
  );

  useFocusEffect(
    useCallback(() => {
      void loadDocuments();
    }, [loadDocuments]),
  );

  const handleDownloadAndShare = async (doc: DocumentItem) => {
    try {
      // 1. Check cached or pending local file on device first (works offline)
      if (doc.localUri && Platform.OS !== 'web') {
        const localInfo = await FileSystem.getInfoAsync(doc.localUri);
        if (localInfo.exists && !localInfo.isDirectory) {
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(doc.localUri, { mimeType: doc.mimeType });
          } else {
            Alert.alert('Stored Locally', `Saved on device at ${doc.localUri}`);
          }
          return;
        }
      }

      const detail = await documentsService.get(doc.id);
      if (detail.localUri && Platform.OS !== 'web') {
        const localInfo = await FileSystem.getInfoAsync(detail.localUri);
        if (localInfo.exists && !localInfo.isDirectory) {
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(detail.localUri, { mimeType: doc.mimeType });
          }
          return;
        }
      }

      if (!detail.downloadToken) {
        Alert.alert(
          'Offline / Not Cached',
          'Connect to the internet and sign in to download this cloud file to your device.',
        );
        return;
      }

      const url = documentsService.getDownloadUrl(doc.id, detail.downloadToken);
      const docsDir = await localDb.getDocsDir();
      const safeName = doc.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const targetUri = `${docsDir}${doc.id}_${safeName}`;
      const result = await FileSystem.downloadAsync(url, targetUri);
      await documentsService.cacheDownloadedUri(doc.id, result.uri);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { mimeType: doc.mimeType });
      } else {
        Alert.alert('Downloaded', `Cached locally at ${result.uri}`);
      }
    } catch (err) {
      Alert.alert(
        'Download Failed',
        err instanceof Error ? err.message : 'Unable to open or download document',
      );
    }
  };

  const handleDelete = (doc: DocumentItem) => {
    Alert.alert('Delete Document', `Delete "${doc.fileName}" permanently?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await documentsService.remove(doc.id);
            setDocs((prev) => prev.filter((item) => item.id !== doc.id));
          } catch (err) {
            Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete');
          }
        },
      },
    ]);
  };

  const handleDocOptions = (doc: DocumentItem) => {
    setSelectedDoc(doc);
  };

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateText}>Loading documents…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load documents</Text>
          <Text style={styles.stateText}>{error}</Text>
          <AppButton
            title="Retry"
            onPress={() => void loadDocuments()}
            variant="secondary"
            style={styles.retryBtn}
          />
        </View>
      );
    }

    if (docs.length === 0) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="folder-open-outline" size={40} color={colors.textMuted} />
          <Text style={styles.stateTitle}>No documents found</Text>
          <Text style={styles.stateText}>
            Upload PDFs, court orders, client ID proofs, or legal drafts.
          </Text>
          <AppButton
            title="Upload Document"
            onPress={() => router.push('/documents/new')}
            style={styles.retryBtn}
          />
        </View>
      );
    }

    return docs.map((doc) => {
      const linkLabel = doc.case?.title || doc.client?.name || doc.category || 'Practice File';
      const subtitle = `${linkLabel} · ${formatFileSize(doc.fileSize)} · ${formatCaseDate(
        doc.createdAt,
      )}`;
      return (
        <DocumentCard
          key={doc.id}
          title={doc.fileName}
          subtitle={subtitle}
          type={getDocumentTypeBadge(doc.fileName, doc.mimeType)}
          onPress={() => handleDocOptions(doc)}
          onOptionsPress={() => handleDocOptions(doc)}
        />
      );
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ScreenHeader
          title="Documents"
          centeredTitle
          showBack
          rightAction={
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() =>
                  void printReport({
                    title: 'Documents Index',
                    subtitle: `Category: ${selectedCategory}${debouncedSearch ? ` · Search: "${debouncedSearch}"` : ''}`,
                    sections: [
                      {
                        heading: `Documents (${docs.length})`,
                        table: {
                          headers: ['File Name', 'Category', 'Type', 'Size', 'Uploaded'],
                          rows: docs.map((d) => [
                            d.fileName,
                            d.category || 'GENERAL',
                            getDocumentTypeBadge(d.mimeType, d.fileName),
                            formatFileSize(d.fileSize),
                            formatCaseDate(d.createdAt) ?? '-',
                          ]),
                        },
                      },
                    ],
                  })
                }
                accessibilityLabel="Print Documents Index"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="print-outline" size={21} color={colors.textPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSearchOpen(!searchOpen)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name={searchOpen ? 'close' : 'search-outline'}
                  size={22}
                  color={colors.textPrimary}
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/documents/new?capture=camera')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel="Scan with Camera"
              >
                <Ionicons name="camera-outline" size={22} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/documents/new')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel="Upload Document"
              >
                <Ionicons name="cloud-upload-outline" size={22} color={colors.primary} />
              </TouchableOpacity>
            </View>
          }
        />

        {searchOpen && (
          <SearchBar
            placeholder="Search documents..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            onClear={() => setSearchQuery('')}
          />
        )}

        <FilterPills
          options={DOCUMENT_CATEGORIES}
          selected={selectedCategory}
          onSelect={setSelectedCategory}
        />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                void loadDocuments('refresh');
              }}
              tintColor={colors.primary}
            />
          }
        >
          {renderBody()}
        </ScrollView>

        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push('/documents/new')}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={26} color={colors.onPrimary} />
        </TouchableOpacity>

        <ActionSheetModal
          visible={Boolean(selectedDoc)}
          title={selectedDoc?.fileName ?? 'Document'}
          subtitle={
            selectedDoc
              ? `${formatFileSize(selectedDoc.fileSize)} • ${selectedDoc.category ?? 'Document'}`
              : undefined
          }
          onClose={() => setSelectedDoc(null)}
          options={
            selectedDoc
              ? [
                  {
                    label: 'Open / Share File',
                    icon: 'share-outline',
                    onPress: () => void handleDownloadAndShare(selectedDoc),
                  },
                  ...(selectedDoc.caseId
                    ? [
                        {
                          label: 'View Linked Case',
                          icon: 'briefcase-outline' as const,
                          onPress: () => router.push(`/cases/${selectedDoc.caseId}`),
                        },
                      ]
                    : []),
                  ...(selectedDoc.clientId
                    ? [
                        {
                          label: 'View Linked Client',
                          icon: 'person-outline' as const,
                          onPress: () => router.push(`/clients/${selectedDoc.clientId}`),
                        },
                      ]
                    : []),
                  {
                    label: 'Delete Document',
                    icon: 'trash-outline',
                    destructive: true,
                    onPress: () => handleDelete(selectedDoc),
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
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  headerActions: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md },
  listContent: { paddingTop: SPACING.xs, paddingBottom: 88, flexGrow: 1 },
  stateContainer: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: SPACING.xxxl * 2,
    gap: SPACING.sm,
  },
  stateTitle: { fontSize: 16, fontWeight: '700' as const, color: COLORS.textPrimary },
  stateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  retryBtn: { marginTop: SPACING.sm, minWidth: 150 },
  fab: {
    position: 'absolute' as const,
    right: SPACING.lg,
    bottom: SPACING.xl,
    width: 54,
    height: 54,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    elevation: 4,
  },
});

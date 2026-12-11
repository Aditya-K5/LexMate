import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Platform,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { SearchBar } from '../../src/components/ui/SearchBar';
import { FilterPills } from '../../src/components/ui/FilterPills';
import { CaseCard } from '../../src/components/ui/CaseCard';
import { AppButton } from '../../src/components/ui/AppButton';
import { translate, usePrefsStore } from '../../src/stores/prefs.store';
import {
  CASE_FILTERS,
  CASE_FILTER_STATUS,
  CaseFilter,
  CaseListItem,
  caseStatusLabel,
  caseStatusVariant,
  casesService,
  formatCaseDate,
} from '../../src/services/cases.service';

export default function MyCasesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const language = usePrefsStore((s) => s.language);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<CaseFilter>('All');
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadCases = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial' && !hasLoadedRef.current) {
        setIsLoading(true);
      }
      setError(null);

      try {
        const status = selectedFilter === 'All' ? undefined : CASE_FILTER_STATUS[selectedFilter];
        const response = await casesService.list({
          search: debouncedSearch || undefined,
          status,
          limit: 50,
          sortBy: 'createdAt',
          sortOrder: 'desc',
        });
        setCases(response.data ?? []);
        hasLoadedRef.current = true;
      } catch (err) {
        setCases([]);
        setError(err instanceof Error ? err.message : 'Unable to load cases');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [debouncedSearch, selectedFilter],
  );

  useFocusEffect(
    useCallback(() => {
      void loadCases();
    }, [loadCases]),
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    void loadCases('refresh');
  };

  const hasActiveQuery = debouncedSearch.length > 0 || selectedFilter !== 'All';

  const handleFilterSelect = (option: string) => {
    if ((CASE_FILTERS as readonly string[]).includes(option)) {
      setSelectedFilter(option as CaseFilter);
    }
  };

  const renderEmptyOrState = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateText}>Loading cases…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load cases</Text>
          <Text style={styles.stateText}>{error}</Text>
          <AppButton
            title="Retry"
            onPress={() => void loadCases()}
            variant="secondary"
            style={styles.retryButton}
          />
        </View>
      );
    }

    return (
      <View style={styles.stateContainer}>
        <Ionicons
          name={hasActiveQuery ? 'search-outline' : 'folder-open-outline'}
          size={40}
          color={colors.textMuted}
        />
        <Text style={styles.stateTitle}>
          {hasActiveQuery ? 'No cases found' : 'No cases yet'}
        </Text>
        <Text style={styles.stateText}>
          {hasActiveQuery
            ? 'Try a different search term or filter.'
            : 'Create your first case to get started.'}
        </Text>
        {!hasActiveQuery && (
          <AppButton
            title="New Case"
            onPress={() => router.push('/cases/new')}
            style={styles.retryButton}
          />
        )}
      </View>
    );
  };

  const renderCaseItem = useCallback(
    ({ item }: { item: CaseListItem }) => (
      <CaseCard
        title={item.title}
        subtitle={`${item.caseNumber} · ${item.court}`}
        status={caseStatusLabel(item.status)}
        statusVariant={caseStatusVariant(item.status)}
        nextHearingDate={item.nextHearingDate ? formatCaseDate(item.nextHearingDate) : undefined}
        onPress={() => router.push(`/cases/${item.id}`)}
      />
    ),
    [router],
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        {/* Top Header */}
        <View style={styles.header}>
          <Text style={styles.title}>{translate(language, 'myCases')}</Text>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/cases/new')}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={22} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>

        {/* Search */}
        <SearchBar
          placeholder="Search cases..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
        />

        {/* Filter Pills */}
        <FilterPills
          options={[...CASE_FILTERS]}
          selected={selectedFilter}
          onSelect={handleFilterSelect}
        />

        {/* Cases List */}
        <FlatList
          data={isLoading || error ? [] : cases}
          keyExtractor={(item) => item.id}
          renderItem={renderCaseItem}
          ListEmptyComponent={renderEmptyOrState}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: SPACING.sm,
  },
  title: {
    fontSize: 24,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
  },
  addButton: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  listContent: {
    paddingBottom: SPACING.xxl,
  },
  stateContainer: {
    paddingVertical: SPACING.xxxl,
    alignItems: 'center' as const,
    gap: SPACING.xs,
  },
  stateTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginTop: SPACING.sm,
  },
  stateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  retryButton: {
    marginTop: SPACING.md,
    minWidth: 140,
  },
});

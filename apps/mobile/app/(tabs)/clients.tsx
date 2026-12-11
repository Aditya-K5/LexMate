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
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { AppButton } from '../../src/components/ui/AppButton';
import { translate, usePrefsStore } from '../../src/stores/prefs.store';
import {
  clientInitials,
  ClientListItem,
  clientsService,
} from '../../src/services/clients.service';

export default function ClientsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const language = usePrefsStore((s) => s.language);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadClients = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial' && !hasLoadedRef.current) {
        setIsLoading(true);
      }
      setError(null);

      try {
        const res = await clientsService.list({
          search: debouncedSearch || undefined,
          limit: 50,
        });
        setClients(res.data ?? []);
        hasLoadedRef.current = true;
      } catch (err) {
        setClients([]);
        setError(err instanceof Error ? err.message : 'Unable to load clients');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [debouncedSearch],
  );

  useFocusEffect(
    useCallback(() => {
      void loadClients();
    }, [loadClients]),
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    void loadClients('refresh');
  };

  const renderEmptyOrState = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateText}>Loading clients…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load clients</Text>
          <Text style={styles.stateText}>{error}</Text>
          <AppButton
            title="Retry"
            onPress={() => void loadClients()}
            variant="secondary"
            style={styles.actionBtn}
          />
        </View>
      );
    }

    const hasSearch = debouncedSearch.length > 0;
    return (
      <View style={styles.stateContainer}>
        <Ionicons
          name={hasSearch ? 'search-outline' : 'people-outline'}
          size={40}
          color={colors.textMuted}
        />
        <Text style={styles.stateTitle}>
          {hasSearch ? 'No clients found' : 'No clients yet'}
        </Text>
        <Text style={styles.stateText}>
          {hasSearch
            ? 'Try searching by a different name, phone, or email.'
            : 'Add your first client to manage cases and billing.'}
        </Text>
        {!hasSearch && (
          <AppButton
            title="Add Client"
            onPress={() => router.push('/clients/new')}
            style={styles.actionBtn}
          />
        )}
      </View>
    );
  };

  const renderClientItem = useCallback(
    ({ item: client }: { item: ClientListItem }) => (
      <TouchableOpacity
        style={styles.clientCard}
        onPress={() => router.push(`/clients/${client.id}`)}
        activeOpacity={0.7}
      >
        <AvatarCircle initials={clientInitials(client.name)} size={46} />
        <View style={styles.clientInfo}>
          <Text style={styles.clientName} numberOfLines={1}>
            {client.name}
          </Text>
          <Text style={styles.clientContact} numberOfLines={1}>
            {client.email || client.companyName || 'No email'}
          </Text>
          <Text style={styles.clientPhone}>{client.phone}</Text>
        </View>

        <View style={styles.rightColumn}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {client.activeCasesCount} {client.activeCasesCount === 1 ? 'Case' : 'Cases'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </TouchableOpacity>
    ),
    [colors.textMuted, router, styles],
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{translate(language, 'clients')}</Text>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/clients/new')}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={22} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>

        <SearchBar
          placeholder="Search clients..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
        />

        <FlatList
          data={isLoading || error ? [] : clients}
          keyExtractor={(item) => item.id}
          renderItem={renderClientItem}
          ListEmptyComponent={renderEmptyOrState}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: SPACING.sm,
  },
  title: { fontSize: 24, fontWeight: '800' as const, color: COLORS.textPrimary },
  addButton: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  listContent: {
    paddingVertical: SPACING.sm,
    paddingBottom: SPACING.xxl,
    flexGrow: 1,
  },
  clientCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  clientInfo: { flex: 1, marginLeft: SPACING.md, marginRight: SPACING.sm },
  clientName: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  clientContact: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  clientPhone: { fontSize: 11, color: COLORS.textMuted },
  rightColumn: { alignItems: 'flex-end' as const, gap: SPACING.sm },
  badge: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  badgeText: { fontSize: 10, fontWeight: '700' as const, color: COLORS.textPrimary },
  stateContainer: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: SPACING.xxxl * 2,
    gap: SPACING.sm,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginTop: SPACING.xs,
  },
  stateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
    paddingHorizontal: SPACING.lg,
  },
  actionBtn: { marginTop: SPACING.sm, minWidth: 140 },
});

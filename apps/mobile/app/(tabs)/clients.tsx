import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../src/theme/tokens';
import { SearchBar } from '../../src/components/ui/SearchBar';
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { AppButton } from '../../src/components/ui/AppButton';
import {
  clientInitials,
  ClientListItem,
  clientsService,
} from '../../src/services/clients.service';

export default function ClientsScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadClients = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'initial') {
        setIsLoading(true);
      }
      setError(null);

      try {
        const res = await clientsService.list({
          search: debouncedSearch || undefined,
          limit: 50,
        });
        setClients(res.data ?? []);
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

  const renderContent = () => {
    if (isLoading) {
      return (
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.stateText}>Loading clients…</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.stateContainer}>
          <Ionicons name="alert-circle" size={36} color={COLORS.red} />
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

    if (clients.length === 0) {
      const hasSearch = debouncedSearch.length > 0;
      return (
        <View style={styles.stateContainer}>
          <Ionicons
            name={hasSearch ? 'search-outline' : 'people-outline'}
            size={40}
            color={COLORS.textMuted}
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
    }

    return clients.map((client) => (
      <TouchableOpacity
        key={client.id}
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
          <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
        </View>
      </TouchableOpacity>
    ));
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Clients</Text>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/clients/new')}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={22} color={COLORS.textInverse} />
          </TouchableOpacity>
        </View>

        <SearchBar
          placeholder="Search clients..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
        />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.primary}
            />
          }
        >
          {renderContent()}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
  },
  title: { fontSize: 24, fontWeight: '800', color: COLORS.textPrimary },
  addButton: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingVertical: SPACING.sm,
    paddingBottom: SPACING.xxl,
    flexGrow: 1,
  },
  clientCard: {
    flexDirection: 'row',
    alignItems: 'center',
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
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  clientContact: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  clientPhone: { fontSize: 11, color: COLORS.textMuted },
  rightColumn: { alignItems: 'flex-end', gap: SPACING.sm },
  badge: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  badgeText: { fontSize: 10, fontWeight: '700', color: COLORS.textPrimary },
  stateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xxxl * 2,
    gap: SPACING.sm,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: SPACING.xs,
  },
  stateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingHorizontal: SPACING.lg,
  },
  actionBtn: { marginTop: SPACING.sm, minWidth: 140 },
});

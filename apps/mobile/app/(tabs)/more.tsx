import React from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { StatusBadge } from '../../src/components/ui/StatusBadge';
import { useAuthStore } from '../../src/stores/auth.store';

interface MenuItemProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: React.ReactNode;
  onPress: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({
  icon,
  title,
  subtitle,
  badge,
  onPress,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <TouchableOpacity
      style={styles.menuItem}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.iconBox}>{icon}</View>
      <View style={styles.menuInfo}>
        <View style={styles.titleRow}>
          <Text style={styles.menuTitle}>{title}</Text>
          {badge}
        </View>
        <Text style={styles.menuSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
};

export default function MoreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user, isGuest } = useAuthStore();

  const displayName = user?.name || (isGuest ? 'Offline Advocate' : 'Adv. Sharma');
  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'AS';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title}>More</Text>
        </View>

        {/* Profile Card */}
        <TouchableOpacity
          style={styles.profileCard}
          onPress={() => router.push('/profile/edit')}
          activeOpacity={0.75}
        >
          <AvatarCircle initials={initials} imageUri={user?.avatarUrl} size={54} />
          <View style={styles.profileText}>
            <Text style={styles.profileName} numberOfLines={1}>
              {displayName}
            </Text>
          </View>
          <Ionicons name="create-outline" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        {/* Practice Hub Section */}
        <Text style={styles.sectionHeader}>PRACTICE HUB</Text>
        <View style={styles.menuGroup}>
          <MenuItem
            icon={<Ionicons name="document-text-outline" size={20} color={colors.blue} />}
            title="Documents"
            subtitle="Case files, court orders & offline file vault"
            onPress={() => router.push('/documents')}
          />
          <MenuItem
            icon={<MaterialCommunityIcons name="chip" size={20} color={colors.blue} />}
            title="AI Assistant"
            subtitle="Instant document analysis & queries"
            badge={<StatusBadge label="PRO" variant="PRO" />}
            onPress={() => router.push('/ai')}
          />
          <MenuItem
            icon={<Ionicons name="checkbox-outline" size={20} color={colors.green} />}
            title="Tasks & Deadlines"
            subtitle="Court filings and action items"
            onPress={() => router.push('/tasks')}
          />
          <MenuItem
            icon={<Ionicons name="card-outline" size={20} color={colors.amber} />}
            title="Payments & Billing"
            subtitle="Retainers, fee summaries & invoices"
            onPress={() => router.push('/payments')}
          />
          <MenuItem
            icon={<Ionicons name="notifications-outline" size={20} color={colors.red} />}
            title="Notifications"
            subtitle="Hearing alerts, deadlines & payment reminders"
            onPress={() => router.push('/notifications')}
          />
        </View>

        {/* Settings Navigation Button */}
        <Text style={styles.sectionHeader}>PREFERENCES</Text>
        <View style={styles.menuGroup}>
          <MenuItem
            icon={<Ionicons name="settings-outline" size={20} color={colors.primary} />}
            title="Settings"
            subtitle="Language, theme, reminders, offline sync & account"
            onPress={() => router.push('/settings')}
          />
        </View>
      </ScrollView>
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
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  header: {
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  title: {
    fontSize: 24,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
  },
  profileCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  profileText: {
    marginLeft: SPACING.md,
    flex: 1,
    justifyContent: 'center' as const,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    includeFontPadding: false,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  menuGroup: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden' as const,
    marginBottom: SPACING.md,
  },
  menuItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: SPACING.md,
  },
  menuInfo: {
    flex: 1,
    marginRight: SPACING.sm,
  },
  titleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.xs,
    marginBottom: 2,
  },
  menuTitle: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  menuSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
});

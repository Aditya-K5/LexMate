import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';
import { StatusBadge, StatusVariant } from './StatusBadge';

interface ScheduleCardProps {
  title: string;
  subtitle: string;
  badgeLabel: string;
  badgeVariant?: StatusVariant;
  accentColor?: string;
  onPress?: () => void;
}

export const ScheduleCard: React.FC<ScheduleCardProps> = React.memo(({
  title,
  subtitle,
  badgeLabel,
  badgeVariant,
  accentColor,
  onPress,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={onPress ? 0.7 : 1}
      disabled={!onPress}
    >
      <View style={[styles.accentBar, { backgroundColor: accentColor ?? colors.blue }]} />
      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <StatusBadge label={badgeLabel} variant={badgeVariant} />
    </TouchableOpacity>
  );
});

const createStyles = (COLORS: ThemeColors) => ({
  card: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  accentBar: {
    width: 3,
    height: 32,
    borderRadius: RADIUS.full,
    marginRight: SPACING.md,
  },
  content: {
    flex: 1,
    marginRight: SPACING.sm,
  },
  title: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: 3,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
});

import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';

interface StatCardProps {
  value: string | number;
  label: string;
  color?: string;
  onPress?: () => void;
}

export const StatCard: React.FC<StatCardProps> = React.memo(({
  value,
  label,
  color,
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
      <Text style={[styles.value, { color: color ?? colors.primary }]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
});

const createStyles = (COLORS: ThemeColors) => ({
  card: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  value: {
    fontSize: 20,
    fontWeight: '700' as const,
    marginBottom: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: '500' as const,
    color: COLORS.textSecondary,
  },
});

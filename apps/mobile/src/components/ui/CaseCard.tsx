import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';
import { StatusBadge, StatusVariant } from './StatusBadge';

interface CaseCardProps {
  title: string;
  subtitle: string;
  status: string;
  statusVariant?: StatusVariant;
  nextHearingDate?: string;
  onPress: () => void;
}

export const CaseCard: React.FC<CaseCardProps> = React.memo(({
  title,
  subtitle,
  status,
  statusVariant,
  nextHearingDate,
  onPress,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.topRow}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <StatusBadge label={status} variant={statusVariant} />
      </View>

      <Text style={styles.subtitle} numberOfLines={1}>
        {subtitle}
      </Text>

      {nextHearingDate && (
        <View style={styles.bottomRow}>
          <Text style={styles.hearingLabel}>
            Next Hearing: <Text style={styles.hearingValue}>{nextHearingDate}</Text>
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      )}
    </TouchableOpacity>
  );
});

const createStyles = (COLORS: ThemeColors) => ({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  topRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    flex: 1,
    marginRight: SPACING.sm,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: SPACING.sm,
  },
  bottomRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    marginTop: 2,
  },
  hearingLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  hearingValue: {
    fontSize: 12,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
  },
});

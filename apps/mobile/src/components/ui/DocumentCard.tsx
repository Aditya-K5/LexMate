import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';

interface FileBadgeProps {
  type: string;
}

export const FileBadge: React.FC<FileBadgeProps> = React.memo(({ type }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const norm = type.toUpperCase();
  let bg = colors.surfaceSubtle;
  let color = colors.textSecondary;

  if (norm.includes('PDF')) {
    bg = colors.redLight;
    color = colors.red;
  } else if (norm.includes('DOC') || norm.includes('WORD')) {
    bg = colors.blueLight;
    color = colors.blue;
  } else if (norm.includes('ZIP') || norm.includes('ARCHIVE')) {
    bg = colors.greenLight;
    color = colors.greenDark;
  }

  const label = norm.includes('PDF')
    ? 'PDF'
    : norm.includes('ZIP')
      ? 'ZIP'
      : norm.includes('DOC')
        ? 'DOC'
        : norm.slice(0, 3);

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.text, { color }]}>{label}</Text>
    </View>
  );
});

interface DocumentCardProps {
  title: string;
  subtitle: string;
  type: string;
  onPress?: () => void;
  onOptionsPress?: () => void;
}

export const DocumentCard: React.FC<DocumentCardProps> = React.memo(({
  title,
  subtitle,
  type,
  onPress,
  onOptionsPress,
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
      <FileBadge type={type} />
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {onOptionsPress ? (
        <TouchableOpacity
          onPress={onOptionsPress}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel="Document options"
        >
          <Ionicons name="ellipsis-vertical" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      ) : onPress ? (
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      ) : null}
    </TouchableOpacity>
  );
});

const createStyles = (COLORS: ThemeColors) => ({
  badge: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: SPACING.md,
  },
  text: {
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.5,
  },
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
  info: {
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

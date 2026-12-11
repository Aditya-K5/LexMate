import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightAction?: React.ReactNode;
  centeredTitle?: boolean;
  badge?: React.ReactNode;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  rightAction,
  centeredTitle = false,
  badge,
}) => {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    }
  };

  return (
    <View style={styles.container}>
      <View style={centeredTitle ? styles.leftSlotCentered : styles.leftRow}>
        {showBack && (
          <TouchableOpacity
            onPress={handleBack}
            style={styles.backButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        )}
        {!centeredTitle && (
          <View style={styles.titleBlock}>
            <View style={styles.titleRow}>
              <Text style={styles.largeTitle} numberOfLines={1}>
                {title}
              </Text>
              {badge}
            </View>
            {subtitle && (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            )}
          </View>
        )}
      </View>

      {centeredTitle && (
        <View style={styles.centeredContainer}>
          <View style={styles.titleRow}>
            <Text style={styles.centerTitle} numberOfLines={1}>
              {title}
            </Text>
            {badge}
          </View>
          {subtitle && (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          )}
        </View>
      )}

      <View style={centeredTitle ? styles.rightSlotCentered : styles.rightContainer}>
        {rightAction}
      </View>
    </View>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  container: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: SPACING.md,
    minHeight: 48,
    gap: SPACING.xs,
  },
  leftRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flex: 1,
    minWidth: 0,
  },
  leftSlotCentered: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    minWidth: 32,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  backButton: {
    marginRight: SPACING.sm,
  },
  titleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.xs,
    maxWidth: '100%' as const,
  },
  largeTitle: {
    fontSize: 24,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  centerTitle: {
    fontSize: 17,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  centeredContainer: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: SPACING.xs,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  rightContainer: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  rightSlotCentered: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'flex-end' as const,
    minWidth: 32,
  },
});

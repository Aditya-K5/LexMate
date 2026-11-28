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
      <View style={styles.leftRow}>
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
          <View>
            <View style={styles.titleRow}>
              <Text style={styles.largeTitle}>{title}</Text>
              {badge}
            </View>
            {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
          </View>
        )}
      </View>

      {centeredTitle && (
        <View style={styles.centeredContainer}>
          <View style={styles.titleRow}>
            <Text style={styles.centerTitle}>{title}</Text>
            {badge}
          </View>
          {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
      )}

      <View style={styles.rightContainer}>{rightAction}</View>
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
  },
  leftRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flex: 1,
  },
  backButton: {
    marginRight: SPACING.md,
  },
  titleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.xs,
  },
  largeTitle: {
    fontSize: 24,
    fontWeight: '800' as const,
    color: COLORS.textPrimary,
  },
  centerTitle: {
    fontSize: 17,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
  },
  centeredContainer: {
    position: 'absolute' as const,
    left: 48,
    right: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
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
});

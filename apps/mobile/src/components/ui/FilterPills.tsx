import React from 'react';
import { ScrollView, TouchableOpacity, Text, View } from 'react-native';
import { RADIUS, SPACING, ThemeColors, useThemedStyles } from '../../theme/useTheme';

interface FilterPillsProps {
  options: readonly string[];
  selected: string;
  onSelect: (option: string) => void;
}

export const FilterPills: React.FC<FilterPillsProps> = ({
  options,
  selected,
  onSelect,
}) => {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {options.map((option) => {
          const isActive = option === selected;
          return (
            <TouchableOpacity
              key={option}
              style={[styles.pill, isActive ? styles.activePill : styles.inactivePill]}
              onPress={() => onSelect(option)}
              activeOpacity={0.7}
            >
              <Text style={[styles.pillText, isActive ? styles.activeText : styles.inactiveText]}>
                {option}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  container: {
    marginVertical: SPACING.md,
  },
  scrollContent: {
    gap: SPACING.sm,
    paddingRight: SPACING.lg,
  },
  pill: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  activePill: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  inactivePill: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600' as const,
  },
  activeText: {
    color: COLORS.onPrimary,
  },
  inactiveText: {
    color: COLORS.textSecondary,
  },
});

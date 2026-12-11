import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { RADIUS, SPACING, ThemeColors, useThemedStyles } from '../../theme/useTheme';

export interface DayItem {
  dayName: string; // "Mon", "Tue", etc.
  dayNumber: number; // 22, 23, etc.
  dateString: string; // ISO date or unique key
}

interface DatePickerStripProps {
  days: DayItem[];
  selectedDate: string;
  onSelectDate: (dateString: string) => void;
}

export const DatePickerStrip: React.FC<DatePickerStripProps> = ({
  days,
  selectedDate,
  onSelectDate,
}) => {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.container}>
      {days.map((item) => {
        const isSelected = item.dateString === selectedDate;
        return (
          <TouchableOpacity
            key={item.dateString}
            style={[styles.dayCard, isSelected && styles.selectedDayCard]}
            onPress={() => onSelectDate(item.dateString)}
            activeOpacity={0.7}
          >
            <Text style={[styles.dayName, isSelected ? styles.selectedText : styles.unselectedName]}>
              {item.dayName}
            </Text>
            <Text
              style={[
                styles.dayNumber,
                isSelected ? styles.selectedText : styles.unselectedNumber,
              ]}
            >
              {item.dayNumber}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  container: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    marginVertical: SPACING.md,
  },
  dayCard: {
    flex: 1,
    maxWidth: 50,
    height: 64,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginHorizontal: 2,
  },
  selectedDayCard: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  dayName: {
    fontSize: 11,
    fontWeight: '500' as const,
    marginBottom: 4,
  },
  dayNumber: {
    fontSize: 16,
    fontWeight: '700' as const,
  },
  selectedText: {
    color: COLORS.onPrimary,
  },
  unselectedName: {
    color: COLORS.textSecondary,
  },
  unselectedNumber: {
    color: COLORS.textPrimary,
  },
});

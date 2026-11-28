import React from 'react';
import { View, Text } from 'react-native';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';

export type StatusVariant =
  | 'HEARING'
  | 'MEETING'
  | 'ONGOING'
  | 'ON HOLD'
  | 'DEADLINE'
  | 'PRO'
  | 'COMPLETED'
  | 'PENDING';

interface StatusBadgeProps {
  label: string;
  variant?: StatusVariant;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, variant }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const norm = (variant || label).toUpperCase() as StatusVariant;

  let bg = colors.surfaceSubtle;
  let text = colors.textSecondary;

  if (norm === 'HEARING' || norm === 'PRO') {
    bg = norm === 'PRO' ? colors.blueBadge : colors.blueLight;
    text = colors.blue;
  } else if (norm === 'MEETING' || norm === 'ONGOING' || norm === 'COMPLETED') {
    bg = colors.greenLight;
    text = colors.greenDark;
  } else if (norm === 'ON HOLD' || norm === 'PENDING') {
    bg = colors.amberLight;
    text = colors.amberDark;
  } else if (norm === 'DEADLINE') {
    bg = colors.redLight;
    text = colors.red;
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.text, { color: text }]}>{label.toUpperCase()}</Text>
    </View>
  );
};

const createStyles = (_COLORS: ThemeColors) => ({
  badge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    alignSelf: 'flex-start' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  text: {
    fontSize: 10,
    fontWeight: '700' as const,
    letterSpacing: 0.5,
  },
});

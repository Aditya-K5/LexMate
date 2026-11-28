import React from 'react';
import { View, Text, Image } from 'react-native';
import { ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';

interface AvatarCircleProps {
  initials: string;
  imageUri?: string | null;
  size?: number;
  backgroundColor?: string;
  textColor?: string;
}

export const AvatarCircle: React.FC<AvatarCircleProps> = ({
  initials,
  imageUri,
  size = 44,
  backgroundColor,
  textColor,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  if (imageUri) {
    return (
      <Image
        source={{ uri: imageUri }}
        style={[
          styles.image,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: backgroundColor ?? colors.primary,
        },
      ]}
    >
      <Text
        style={[
          styles.text,
          {
            color: textColor ?? colors.onPrimary,
            fontSize: size * 0.38,
          },
        ]}
      >
        {initials.toUpperCase()}
      </Text>
    </View>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  avatar: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  image: {
    backgroundColor: COLORS.surfaceSubtle,
  },
  text: {
    fontWeight: '700' as const,
    letterSpacing: 0.5,
  },
});

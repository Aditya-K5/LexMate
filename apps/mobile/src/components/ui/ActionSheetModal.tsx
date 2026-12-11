import React from 'react';
import { Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../theme/useTheme';

export interface ActionSheetOption {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  onPress: () => void;
}

interface ActionSheetModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: ActionSheetOption[];
  onClose: () => void;
}

/**
 * Cross-platform themed action sheet modal so menus with >3 items render all options
 * reliably on both Android and iOS (avoiding Android's 3-button Alert.alert cap).
 */
export const ActionSheetModal: React.FC<ActionSheetModalProps> = ({
  visible,
  title,
  subtitle,
  options,
  onClose,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.groupCard}>
            <View style={styles.headerBox}>
              <Text style={styles.title}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>

            {options.map((opt, index) => (
              <TouchableOpacity
                key={opt.label}
                style={[styles.optionRow, index < options.length - 1 && styles.optionDivider]}
                activeOpacity={0.72}
                onPress={() => {
                  onClose();
                  opt.onPress();
                }}
              >
                {opt.icon ? (
                  <Ionicons
                    name={opt.icon}
                    size={18}
                    color={opt.destructive ? colors.red : colors.textPrimary}
                    style={styles.optionIcon}
                  />
                ) : null}
                <Text style={[styles.optionText, opt.destructive && styles.destructiveText]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity style={styles.cancelButton} activeOpacity={0.75} onPress={onClose}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end' as const,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  sheet: {
    width: '100%' as const,
    maxWidth: 460,
    alignSelf: 'center' as const,
  },
  headerBox: {
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.surfaceSubtle,
  },
  title: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    textAlign: 'center' as const,
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center' as const,
  },
  groupCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden' as const,
  },
  optionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: SPACING.md + 2,
    paddingHorizontal: SPACING.lg,
  },
  optionDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  optionIcon: {
    marginRight: SPACING.sm,
  },
  optionText: {
    fontSize: 15,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  destructiveText: {
    color: COLORS.red,
  },
  cancelButton: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.md + 2,
    alignItems: 'center' as const,
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: COLORS.textSecondary,
  },
});

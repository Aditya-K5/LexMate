import React, { useEffect, useState } from 'react';
import {
  Alert,
  AlertButton,
  AlertOptions,
  Modal,
  Pressable,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { RADIUS, SPACING, ThemeColors, useThemedStyles } from '../../theme/useTheme';

interface DialogRequest {
  title: string;
  message?: string;
  buttons: AlertButton[];
  cancelable: boolean;
}

type Listener = (req: DialogRequest | null) => void;

const queue: DialogRequest[] = [];
let activeRequest: DialogRequest | null = null;
let listener: Listener | null = null;
let alertPatched = false;

function notify() {
  listener?.(activeRequest);
}

function advanceQueue() {
  activeRequest = queue.shift() ?? null;
  notify();
}

export function showAppDialog(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions,
): void {
  const normalizedButtons: AlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];

  const req: DialogRequest = {
    title,
    message,
    buttons: normalizedButtons,
    cancelable: options?.cancelable !== false,
  };

  if (!listener) {
    // Fallback if called before mount
    return;
  }

  if (!activeRequest) {
    activeRequest = req;
    notify();
  } else {
    queue.push(req);
  }
}

export function installThemedAlert(): void {
  if (alertPatched) return;
  alertPatched = true;
  const nativeAlert = Alert.alert.bind(Alert);

  Alert.alert = (
    title: string,
    message?: string,
    buttons?: AlertButton[],
    options?: AlertOptions,
  ) => {
    if (!listener) {
      nativeAlert(title, message, buttons, options);
      return;
    }
    showAppDialog(title, message, buttons, options);
  };
}

export const AppDialogHost: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const [current, setCurrent] = useState<DialogRequest | null>(activeRequest);

  useEffect(() => {
    listener = setCurrent;
    return () => {
      if (listener === setCurrent) {
        listener = null;
      }
    };
  }, []);

  if (!current) {
    return null;
  }

  const handlePressButton = (btn: AlertButton) => {
    advanceQueue();
    btn.onPress?.();
  };

  const handleBackdropDismiss = () => {
    if (!current.cancelable) return;
    const cancelBtn = current.buttons.find((b) => b.style === 'cancel');
    advanceQueue();
    cancelBtn?.onPress?.();
  };

  // Order buttons nicely for horizontal 2-button dialogs: cancel/secondary on left, primary/destructive on right
  const isTwoButtons = current.buttons.length === 2;
  const maxLabelLen = Math.max(...current.buttons.map((b) => (b.text ?? '').length));
  const useRow = isTwoButtons && maxLabelLen <= 18;

  const orderedButtons = useRow
    ? [...current.buttons].sort((a, b) => {
        if (a.style === 'cancel' && b.style !== 'cancel') return -1;
        if (b.style === 'cancel' && a.style !== 'cancel') return 1;
        return 0;
      })
    : current.buttons;

  const primaryIndex = orderedButtons.reduce((chosen, btn, idx) => {
    if (btn.style === 'cancel' || btn.style === 'destructive') return chosen;
    if (useRow) return idx;
    return chosen === -1 ? idx : chosen;
  }, -1);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleBackdropDismiss}
    >
      <Pressable style={styles.backdrop} onPress={handleBackdropDismiss}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}

          <View style={[styles.actionsContainer, useRow ? styles.actionsRow : styles.actionsCol]}>
            {orderedButtons.map((btn, idx) => {
              const isCancel = btn.style === 'cancel';
              const isDestructive = btn.style === 'destructive';
              const isPrimary = !isCancel && !isDestructive && idx === primaryIndex;

              return (
                <TouchableOpacity
                  key={`${btn.text ?? 'btn'}-${idx}`}
                  style={[
                    styles.buttonBase,
                    useRow && styles.buttonRowFlex,
                    isPrimary && styles.buttonPrimary,
                    isDestructive && styles.buttonDestructive,
                    !isPrimary && !isDestructive && styles.buttonSecondary,
                  ]}
                  activeOpacity={0.78}
                  onPress={() => handlePressButton(btn)}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      isPrimary && styles.buttonPrimaryText,
                      isDestructive && styles.buttonDestructiveText,
                      isCancel && styles.buttonCancelText,
                    ]}
                    numberOfLines={1}
                  >
                    {btn.text || 'OK'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const createStyles = (COLORS: ThemeColors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.xl,
  },
  card: {
    width: '100%' as const,
    maxWidth: 380,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs + 2,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
    marginBottom: SPACING.lg,
  },
  actionsContainer: {
    marginTop: SPACING.xs,
    gap: SPACING.sm,
  },
  actionsRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  actionsCol: {
    flexDirection: 'column' as const,
  },
  buttonBase: {
    minHeight: 44,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  buttonRowFlex: {
    flex: 1,
  },
  buttonPrimary: {
    backgroundColor: COLORS.primary,
  },
  buttonSecondary: {
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  buttonDestructive: {
    backgroundColor: COLORS.redLight,
    borderWidth: 1,
    borderColor: COLORS.red,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  buttonPrimaryText: {
    color: COLORS.onPrimary,
    fontWeight: '700' as const,
  },
  buttonDestructiveText: {
    color: COLORS.red,
    fontWeight: '700' as const,
  },
  buttonCancelText: {
    color: COLORS.textSecondary,
  },
});

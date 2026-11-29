import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING, ThemeColors, useTheme, useThemedStyles } from '../../src/theme/useTheme';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { AppTextInput } from '../../src/components/ui/AppTextInput';
import { AppButton } from '../../src/components/ui/AppButton';
import { useAuthStore } from '../../src/stores/auth.store';

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user, isGuest, updateProfile } = useAuthStore();

  const [name, setName] = useState(user?.name || (isGuest ? 'Offline Advocate' : ''));
  const [avatarUri, setAvatarUri] = useState<string | null>(user?.avatarUrl ?? null);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const initials =
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'AS';

  const pickFromGallery = async () => {
    setErrorMessage(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Photo Access Required',
          'Please allow gallery/photo library permission in device settings.',
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.45,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        setAvatarUri(result.assets[0].uri);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not open gallery');
    }
  };

  const clickPhotoWithCamera = async () => {
    setErrorMessage(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Camera Permission Required',
          'Please allow camera permission in device settings.',
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.45,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        setAvatarUri(result.assets[0].uri);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to open camera on this device',
      );
    }
  };

  const handleChoosePhotoOptions = () => {
    Alert.alert('Profile Photo', 'Select how to set your profile picture', [
      { text: 'Click Photo (Camera)', onPress: () => void clickPhotoWithCamera() },
      { text: 'Choose from Gallery', onPress: () => void pickFromGallery() },
      ...(avatarUri
        ? [{ text: 'Remove Photo', style: 'destructive' as const, onPress: () => setAvatarUri(null) }]
        : []),
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrorMessage('Full name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    setErrorMessage(null);

    try {
      await updateProfile({
        name: trimmed,
        avatarUri,
      });
      router.back();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update profile');
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScreenHeader title="Edit Profile" centeredTitle showBack />

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          {errorMessage && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={16} color={colors.red} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {/* Avatar Picker */}
          <View style={styles.avatarSection}>
            <TouchableOpacity onPress={handleChoosePhotoOptions} activeOpacity={0.8}>
              <AvatarCircle initials={initials} imageUri={avatarUri} size={96} />
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={16} color={colors.textInverse} />
              </View>
            </TouchableOpacity>

            <View style={styles.photoActionRow}>
              <TouchableOpacity
                style={styles.photoActionBtn}
                onPress={() => void clickPhotoWithCamera()}
                activeOpacity={0.75}
              >
                <Ionicons name="camera-outline" size={16} color={colors.blue} />
                <Text style={styles.photoActionText}>Click Photo</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.photoActionBtn}
                onPress={() => void pickFromGallery()}
                activeOpacity={0.75}
              >
                <Ionicons name="images-outline" size={16} color={colors.primary} />
                <Text style={styles.photoActionText}>Gallery</Text>
              </TouchableOpacity>

              {avatarUri ? (
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => setAvatarUri(null)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.red} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          <AppTextInput
            label="Full Name"
            placeholder="e.g. Adv. Rajesh Sharma"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
          />

          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Email</Text>
              <Text style={styles.infoValue}>{user?.email ?? 'offline@kanoondeck.local'}</Text>
            </View>
          </View>

          <AppButton
            title="Save Profile"
            onPress={() => void handleSave()}
            loading={saving}
            style={styles.saveBtn}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors) => ({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  scrollContent: { paddingBottom: SPACING.xxxl },
  avatarSection: {
    alignItems: 'center' as const,
    marginTop: SPACING.md,
    marginBottom: SPACING.xl,
  },
  cameraBadge: {
    position: 'absolute' as const,
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.blue,
    borderWidth: 2,
    borderColor: COLORS.surface,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  photoActionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  photoActionBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
  },
  photoActionText: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: COLORS.textPrimary,
  },
  removeBtn: {
    backgroundColor: COLORS.redLight,
    borderRadius: RADIUS.full,
    padding: SPACING.xs + 3,
  },
  infoCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden' as const,
    marginTop: SPACING.sm,
  },
  infoRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  infoLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500' as const,
  },
  infoValue: {
    fontSize: 13,
    color: COLORS.textPrimary,
    fontWeight: '600' as const,
  },
  errorBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.sm,
    backgroundColor: COLORS.redLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 13, color: COLORS.redDark, fontWeight: '600' as const },
  saveBtn: { marginTop: SPACING.xl },
});

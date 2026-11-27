import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../src/theme/tokens';
import { ScreenHeader } from '../../src/components/ui/ScreenHeader';
import { AvatarCircle } from '../../src/components/ui/AvatarCircle';
import { AppTextInput } from '../../src/components/ui/AppTextInput';
import { AppButton } from '../../src/components/ui/AppButton';
import { useAuthStore } from '../../src/stores/auth.store';

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, organization, isGuest, updateProfile } = useAuthStore();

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
              <Ionicons name="alert-circle" size={16} color={COLORS.red} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {/* Avatar Picker */}
          <View style={styles.avatarSection}>
            <TouchableOpacity onPress={handleChoosePhotoOptions} activeOpacity={0.8}>
              <AvatarCircle initials={initials} imageUri={avatarUri} size={96} />
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={16} color={COLORS.textInverse} />
              </View>
            </TouchableOpacity>

            <View style={styles.photoActionRow}>
              <TouchableOpacity
                style={styles.photoActionBtn}
                onPress={() => void clickPhotoWithCamera()}
                activeOpacity={0.75}
              >
                <Ionicons name="camera-outline" size={16} color={COLORS.blue} />
                <Text style={styles.photoActionText}>Click Photo</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.photoActionBtn}
                onPress={() => void pickFromGallery()}
                activeOpacity={0.75}
              >
                <Ionicons name="images-outline" size={16} color={COLORS.primary} />
                <Text style={styles.photoActionText}>Gallery</Text>
              </TouchableOpacity>

              {avatarUri ? (
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => setAvatarUri(null)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.red} />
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
              <Text style={styles.infoValue}>{user?.email ?? 'offline@lexmate.local'}</Text>
            </View>
            <View style={[styles.infoRow, styles.infoBorder]}>
              <Text style={styles.infoLabel}>Practice</Text>
              <Text style={styles.infoValue}>
                {organization?.name ?? 'Local Mobile Practice'}
              </Text>
            </View>
            <View style={[styles.infoRow, styles.infoBorder]}>
              <Text style={styles.infoLabel}>Role</Text>
              <Text style={styles.infoValue}>
                {isGuest ? 'GUEST · OFFLINE' : user?.role ?? 'LAWYER'}
              </Text>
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

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, paddingHorizontal: SPACING.lg },
  scrollContent: { paddingBottom: SPACING.xxxl },
  avatarSection: {
    alignItems: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.xl,
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.blue,
    borderWidth: 2,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  photoActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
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
    fontWeight: '600',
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
    overflow: 'hidden',
    marginTop: SPACING.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  infoBorder: {
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceSubtle,
  },
  infoLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 13,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.redLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 13, color: COLORS.redDark, fontWeight: '600' },
  saveBtn: { marginTop: SPACING.xl },
});

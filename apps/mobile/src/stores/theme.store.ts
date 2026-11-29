import { Appearance, ColorSchemeName } from 'react-native';
import { create } from 'zustand';
import { SecureStorage } from '../lib/secure-store';
import { DARK_COLORS, LIGHT_COLORS, ThemeColors, ThemeMode } from '../theme/tokens';

export type ThemePreference = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'kanoondeck_theme_mode';

let appearanceSubscription: { remove: () => void } | null = null;

const resolveMode = (
  preference: ThemePreference,
  systemScheme?: ColorSchemeName,
): ThemeMode => {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  const current = systemScheme ?? Appearance.getColorScheme();
  return current === 'dark' ? 'dark' : 'light';
};

interface ThemeState {
  preference: ThemePreference;
  resolvedMode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  initialized: boolean;
  initializeTheme: () => Promise<void>;
  setTheme: (preference: ThemePreference) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: 'light',
  resolvedMode: 'light',
  isDark: false,
  colors: LIGHT_COLORS,
  initialized: false,

  initializeTheme: async () => {
    if (!appearanceSubscription) {
      appearanceSubscription = Appearance.addChangeListener(({ colorScheme }) => {
        const currentPref = get().preference;
        if (currentPref === 'system') {
          const mode = resolveMode('system', colorScheme);
          set({
            resolvedMode: mode,
            isDark: mode === 'dark',
            colors: mode === 'dark' ? DARK_COLORS : LIGHT_COLORS,
          });
        }
      });
    }

    try {
      const saved = await SecureStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        const mode = resolveMode(saved);
        set({
          preference: saved,
          resolvedMode: mode,
          isDark: mode === 'dark',
          colors: mode === 'dark' ? DARK_COLORS : LIGHT_COLORS,
          initialized: true,
        });
        return;
      }
    } catch {
      // Ignore storage read errors and stick to light default
    }

    set({ initialized: true });
  },

  setTheme: async (preference: ThemePreference) => {
    const mode = resolveMode(preference);
    set({
      preference,
      resolvedMode: mode,
      isDark: mode === 'dark',
      colors: mode === 'dark' ? DARK_COLORS : LIGHT_COLORS,
      initialized: true,
    });
    await SecureStorage.setItem(THEME_STORAGE_KEY, preference);
  },

  toggleTheme: async () => {
    const next: ThemePreference = get().resolvedMode === 'dark' ? 'light' : 'dark';
    await get().setTheme(next);
  },
}));

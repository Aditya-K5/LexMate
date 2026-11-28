import { useMemo } from 'react';
import { ImageStyle, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import { useThemeStore } from '../stores/theme.store';
import {
  DARK_COLORS,
  LIGHT_COLORS,
  RADIUS,
  SHADOWS,
  SPACING,
  ThemeColors,
  ThemeMode,
} from './tokens';

export { RADIUS, SHADOWS, SPACING };
export type { ThemeColors, ThemeMode };

type StyleMap = Record<string, ViewStyle | TextStyle | ImageStyle>;
type StyleFactory<T extends StyleMap> = (colors: ThemeColors) => T;

// Per-mode WeakMap ensures each component's StyleSheet is built at most once per theme mode.
const styleCache: Record<ThemeMode, WeakMap<StyleFactory<StyleMap>, StyleMap>> = {
  light: new WeakMap(),
  dark: new WeakMap(),
};

export const useTheme = () => {
  const colors = useThemeStore((s) => s.colors);
  const isDark = useThemeStore((s) => s.isDark);
  const mode = useThemeStore((s) => s.resolvedMode);
  const preference = useThemeStore((s) => s.preference);
  const setTheme = useThemeStore((s) => s.setTheme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  return { colors, isDark, mode, preference, setTheme, toggleTheme };
};

export const useThemedStyles = <T extends StyleMap>(factory: StyleFactory<T>): T => {
  const mode = useThemeStore((s) => s.resolvedMode);

  return useMemo(() => {
    const key = factory as unknown as StyleFactory<StyleMap>;
    const cached = styleCache[mode].get(key);
    if (cached) {
      return cached as T;
    }
    const palette = mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
    const built = StyleSheet.create(factory(palette));
    styleCache[mode].set(key, built as StyleMap);
    return built;
  }, [factory, mode]);
};

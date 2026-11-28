export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  // Primary brand / interactive colors
  primary: string;
  primaryDark: string;
  primaryLight: string;
  onPrimary: string;

  // Surfaces & Backgrounds
  background: string;
  surface: string;
  surfaceSubtle: string;
  surfaceDark: string;

  // Borders
  border: string;
  borderDark: string;
  borderFocus: string;

  // Typography Colors
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  // Semantic Accent Colors
  blue: string;
  blueLight: string;
  blueBadge: string;

  green: string;
  greenDark: string;
  greenLight: string;

  red: string;
  redDark: string;
  redLight: string;

  amber: string;
  amberDark: string;
  amberLight: string;
}

export const LIGHT_COLORS: ThemeColors = {
  primary: '#0F172A', // Dark Navy / Slate 900
  primaryDark: '#0D1322', // Deep Midnight (Welcome screen background)
  primaryLight: '#1E293B',
  onPrimary: '#FFFFFF',

  background: '#F8FAFC', // Slate 50 (App background)
  surface: '#FFFFFF', // Pure White (Cards, inputs)
  surfaceSubtle: '#F1F5F9', // Slate 100 (Segmented tab track, badges)
  surfaceDark: '#1E2538', // Dark card container on welcome screen

  border: '#E2E8F0', // Slate 200 (Default subtle border)
  borderDark: '#334155', // Slate 700 (Welcome outline button)
  borderFocus: '#0F172A',

  textPrimary: '#0F172A', // Dark Slate for headings & titles
  textSecondary: '#64748B', // Slate 500 for subtitles & metadata
  textMuted: '#94A3B8', // Slate 400 for placeholders & icons
  textInverse: '#FFFFFF', // Always crisp white for dark badges/surfaces

  blue: '#2563EB', // Blue 600
  blueLight: '#EFF6FF', // Blue 50
  blueBadge: '#DBEAFE', // Blue 100

  green: '#10B981', // Emerald 500
  greenDark: '#059669', // Emerald 600
  greenLight: '#ECFDF5', // Emerald 50

  red: '#EF4444', // Red 500
  redDark: '#DC2626', // Red 600
  redLight: '#FEE2E2', // Red 50

  amber: '#F59E0B', // Amber 500
  amberDark: '#D97706', // Amber 600
  amberLight: '#FEF3C7', // Amber 100
};

/**
 * Obsidian / Charcoal Dark Mode palette inspired by high-contrast minimal dark UI:
 * near-black OLED canvas (#0B0B0D), elevated charcoal cards (#1A1A1D),
 * subtle borders (#2C2C31), and crisp neutral typography.
 */
export const DARK_COLORS: ThemeColors = {
  primary: '#F4F4F5', // High-contrast Zinc 100 for buttons, active pills & primary icons
  primaryDark: '#0D1322', // Welcome screen canvas
  primaryLight: '#27272A',
  onPrimary: '#0B0B0D', // Crisp dark ink on primary light-neutral fills

  background: '#0B0B0D', // Deep OLED near-black
  surface: '#1A1A1D', // Elevated charcoal cards & inputs
  surfaceSubtle: '#252529', // Subtle tracks, secondary chips & icon wells
  surfaceDark: '#1E2538',

  border: '#2C2C31', // Crisp low-contrast card & input hairlines
  borderDark: '#3F3F46',
  borderFocus: '#F4F4F5',

  textPrimary: '#F4F4F5', // Crisp off-white headings & labels
  textSecondary: '#A1A1AA', // Soft Zinc 400 subtitles & values
  textMuted: '#71717A', // Zinc 500 chevrons, placeholders & muted icons
  textInverse: '#FFFFFF', // Always pure white for colored badges & fixed dark surfaces

  blue: '#60A5FA', // Blue 400 (accessible contrast on #1A1A1D)
  blueLight: 'rgba(59, 130, 246, 0.16)',
  blueBadge: 'rgba(59, 130, 246, 0.28)',

  green: '#34D399', // Emerald 400
  greenDark: '#6EE7B7', // Emerald 300 for badge labels on dark
  greenLight: 'rgba(16, 185, 129, 0.16)',

  red: '#F87171', // Red 400
  redDark: '#FCA5A5', // Red 300
  redLight: 'rgba(239, 68, 68, 0.16)',

  amber: '#FBBF24', // Amber 400
  amberDark: '#FCD34D', // Amber 300
  amberLight: 'rgba(245, 158, 11, 0.16)',
};

// Backward-compatible default reference for light defaults
export const COLORS = LIGHT_COLORS;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const RADIUS = {
  xs: 4,
  sm: 6,
  md: 10,
  lg: 12,
  xl: 16,
  xxl: 24,
  full: 9999,
};

export const SHADOWS = {
  subtle: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
};

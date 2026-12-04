import { ColorSchemeName } from 'react-native';
import { ThemePreference } from './domain/types';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceRaised: string;
  quoteStart: string;
  quoteEnd: string;
  text: string;
  secondary: string;
  muted: string;
  border: string;
  gold: string;
  buttonGradient: readonly [string, string];
  buttonText: string;
  selectedBg: string;
  doneBg: string;
  doneFg: string;
  error: string;
  scrim: string;
}

export const DARK_COLORS: ThemeColors = {
  background: '#10100E',
  surface: '#1C1B16',
  surfaceRaised: '#242219',
  quoteStart: '#34301E',
  quoteEnd: '#191D17',
  text: '#F5F2EA',
  secondary: '#C0BBAE',
  muted: '#A8A294',
  border: '#3B372C',
  gold: '#E2B963',
  buttonGradient: ['#F5D88A', '#D4A64D'],
  buttonText: '#1C160B',
  selectedBg: '#322919',
  doneBg: '#8DAD99',
  doneFg: '#192C21',
  error: '#FFB4A9',
  scrim: 'rgba(8, 8, 6, 0.72)',
};

export const LIGHT_COLORS: ThemeColors = {
  background: '#FAF7F0',
  surface: '#FFFFFF',
  surfaceRaised: '#F2EDE2',
  quoteStart: '#FFF6DD',
  quoteEnd: '#F4E9CD',
  text: '#25231D',
  secondary: '#5E584A',
  muted: '#665F52',
  border: '#DED5C3',
  gold: '#8C5F16',
  buttonGradient: ['#F4D58A', '#D4A64D'],
  buttonText: '#1C160B',
  selectedBg: '#FFF1D2',
  doneBg: '#CFE4D4',
  doneFg: '#214B33',
  error: '#9F2925',
  scrim: 'rgba(28, 22, 11, 0.45)',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADII = {
  field: 16,
  card: 20,
  quote: 24,
  pill: 28,
  sheetTop: 28,
} as const;

export function resolveTheme(
  preference: ThemePreference,
  systemScheme: ColorSchemeName,
): { isDark: boolean; colors: ThemeColors } {
  const isDark =
    preference === 'dark' || (preference === 'system' && systemScheme === 'dark');
  return {
    isDark,
    colors: isDark ? DARK_COLORS : LIGHT_COLORS,
  };
}

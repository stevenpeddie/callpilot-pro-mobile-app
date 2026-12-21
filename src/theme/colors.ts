import { readAppearance } from './appearance';

/**
 * CallPilot mobile UI kit colours. Text is always black or white; colour
 * means the same thing everywhere:
 * - AI Blue: main actions, links, active tab, positive progress
 * - Mint: done/received, Call and Answer, Connected
 * - Amber: waiting / needs action
 * - Red: missed, unsuccessful, missing, End call, errors
 */
const lightColors = {
  black: '#0B0F19',
  white: '#FFFFFF',

  aiBlue: '#1463FF',
  aiBlueText: '#1463FF',
  aiBlueTint: '#E8F0FD',
  mint: '#2EC4A0',
  /** Mint for icons/arrows on white (spec #0E9F6E). */
  mintText: '#0E9F6E',
  mintTint: '#E3F6EE',
  amber: '#F07A1A',
  amberText: '#F07A1A',
  amberTint: '#FDF1DC',
  red: '#E03131',
  redText: '#E03131',
  redTint: '#FBE5E5',
  lightGrey: '#F5F6F8',
  line: '#E6E8EC',
  callDark: '#1A1D23',

  /* ---- semantic aliases used across the app ---- */
  /** Main action colour (buttons, links, active tab). */
  primary: '#1463FF',
  /** Full-screen dark surface (call screens, black splash). */
  primaryDark: '#0B0F19',
  secondary: '#1463FF',
  primaryTint: '#E8F0FD',

  background: '#FFFFFF',
  surface: '#FFFFFF',

  textPrimary: '#0B0F19',
  /** The kit keeps text black; secondary lines differ by size/weight. */
  textSecondary: '#0B0F19',
  /** Placeholders and disabled hints only. */
  textMuted: '#6B7280',

  border: '#E6E8EC',
  divider: '#E6E8EC',
  cardBorder: '#E6E8EC',
  segmentTrack: '#F5F6F8',

  headerBackground: '#FFFFFF',
  headerText: '#0B0F19',
  headerTextSecondary: '#0B0F19',
  headerControl: '#F5F6F8',

  blueLight: '#E8F0FD',

  success: '#2EC4A0',
  warning: '#F07A1A',
  error: '#E03131',

  disabled: '#C9CDD4',

  // Call screens (black)
  darkControl: '#1A1D23',
  darkControlActive: '#FFFFFF',
  inputDark: '#F5F6F8',
  borderDark: '#E6E8EC',

  /** Text/icons on a coloured fill (blue, mint, red): always white. */
  onAccent: '#FFFFFF',
  /** Default avatar circle. */
  avatarBg: '#0B0F19',
};

type Palette = { [K in keyof typeof lightColors]: string };

/**
 * Black appearance (New Features #21). "black" and "white" are the ink and
 * paper of the UI, so they swap; brand colours stay the same.
 */
const darkColors: Palette = {
  ...lightColors,
  primaryDark: '#000000',
  black: '#FFFFFF',
  white: '#000000',
  aiBlueTint: '#13254A',
  mintText: '#2EC4A0',
  mintTint: '#0F2E29',
  amberTint: '#33230F',
  redTint: '#3A1717',
  lightGrey: '#1A1A1A',
  line: '#2C2C2C',
  primaryTint: '#13254A',
  background: '#000000',
  surface: '#000000',
  textPrimary: '#FFFFFF',
  textSecondary: '#FFFFFF',
  textMuted: '#A3A3A3',
  border: '#2C2C2C',
  divider: '#2C2C2C',
  cardBorder: '#2C2C2C',
  segmentTrack: '#1A1A1A',
  headerBackground: '#000000',
  headerText: '#FFFFFF',
  headerTextSecondary: '#FFFFFF',
  headerControl: '#1A1A1A',
  blueLight: '#13254A',
  disabled: '#444444',
  inputDark: '#1A1A1A',
  borderDark: '#2C2C2C',
  avatarBg: '#333333',
  darkControl: '#2C2C2C',
};

export const isDarkAppearance = readAppearance() === 'black';

export const colors: Palette = isDarkAppearance ? darkColors : lightColors;

export type AppColor = keyof Palette;

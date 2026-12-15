/**
 * GreenGuard — Shared Typography
 * Poppins font family + accessible size scale.
 */

// Font family names loaded from @expo-google-fonts/poppins
export const FONTS = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semiBold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  extraBold: 'Poppins_800ExtraBold',
};

// Accessible size scale (minimum 12 for body, 11 for captions)
export const FONT_SIZE = {
  xs: 11,      // captions, timestamps, badges (was 9–10)
  sm: 13,      // secondary text, descriptions
  base: 15,    // body, card titles
  md: 17,      // subheadings
  lg: 20,      // screen titles
  xl: 24,      // section heroes
  xxl: 32,     // big numbers / stats
  display: 42, // welcome hero
};

// Line height scale
export const LINE_HEIGHT = {
  tight: 1.2,
  normal: 1.5,
  relaxed: 1.7,
};

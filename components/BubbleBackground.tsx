import { StyleSheet, View } from 'react-native';
import { useThemeColors } from '../constants/theme';

/** Soft decorative circles layered above page surfaces without intercepting taps. */
export default function BubbleBackground() {
  const colors = useThemeColors();

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.bubble, styles.large, { backgroundColor: colors.forestSoft, borderColor: colors.forestBorder }]} />
      <View style={[styles.bubble, styles.medium, { backgroundColor: colors.surfaceMuted, borderColor: colors.forestBorder }]} />
      <View style={[styles.bubble, styles.small, { backgroundColor: colors.forestSoft, borderColor: colors.forestBorder }]} />
      <View style={[styles.bubble, styles.dot, { backgroundColor: colors.mintBar }]} />
      <View style={[styles.bubble, styles.tiny, { backgroundColor: colors.forestSoft }]} />
      <View style={[styles.headerRing, styles.headerRingLarge, { borderColor: '#FFFFFF' }]} />
      <View style={[styles.headerRing, styles.headerRingSmall, { borderColor: '#FFFFFF' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    borderRadius: 999,
    opacity: 0.28,
    borderWidth: 1,
  },
  large: { width: 220, height: 220, top: 130, right: -112 },
  medium: { width: 160, height: 160, top: 350, left: -94 },
  small: { width: 132, height: 132, bottom: 115, right: -62 },
  dot: { width: 24, height: 24, top: 270, right: 36, borderWidth: 0, opacity: 0.4 },
  tiny: { width: 16, height: 16, bottom: 295, left: 38, borderWidth: 0, opacity: 0.42 },
  headerRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 2,
    opacity: 0.2,
  },
  headerRingLarge: { width: 190, height: 190, top: -112, right: -48 },
  headerRingSmall: { width: 72, height: 72, top: 32, left: 82 },
});
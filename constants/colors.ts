/**
 * GreenGuard — Shared Color Palette (Sage-Forest & Clean Off-White Light System)
 * Single source of truth for all screen colors.
 * Municipality of Buug, Zamboanga Sibugay
 */
export const COLORS = {
  // Light Canvas & Card Surfaces
  bg: '#F4F6F4',           // Clean Soft Off-White Canvas
  bgDark: '#EBF0EC',       // Subtle Alternate Light Surface
  cardBg: '#FFFFFF',       // Crisp White Cards
  surfaceMuted: '#EAF1EB', // Soft Sage Inner Wells & Tracks
  panelBg: 'rgba(255, 255, 255, 0.92)',

  // Sage-Forest Brand Header & Primary Theme
  forest: '#2E5A40',       // Primary Sage-Forest Green Header
  forestDark: '#234732',   // Deeper Forest (pressed / active)
  forestSoft: '#E5F0E7',   // Soft Sage-Mint Pill & Icon Background
  forestBorder: '#CFE0D3', // Soft Sage Border
  mintBar: '#B8D8BE',      // Soft Sage Chart / Highlight Fill
  dark: '#2E5A40',         // Legacy alias mapped to Sage-Forest Green

  // Primary Accents
  accent: '#2E5A40',       // Primary CTA & Active Brand Accent
  accentLight: '#3B6E50',  // Hover / Active Sage-Forest
  accentAlt: '#4A7C59',    // Secondary Sage Accent

  // Status / Semantic (high contrast on white surfaces)
  mint: '#16A34A',         // Fresh Success Green
  cyan: '#0284C7',         // Info / In-Progress Blue
  danger: '#DC2626',       // Error / Clinical Red
  warning: '#D97706',      // Warning / Hazardous Amber (semantic only)
  amberSoft: '#FEF3C7',    // Soft Amber Badge Fill

  // Ring / Chart Colors (dashboard)
  ringPink: '#2E5A40',     // Total Reports Ring (Sage-Forest)
  ringGold: '#16A34A',     // Clear Rate Ring (Success Green)
  ringGreen: '#0284C7',    // Serviced Ring (Info Blue)

  // Text
  text: '#141C16',         // Primary Deep Forest Charcoal
  textSecondary: '#5A695F',// Secondary Slate-Sage Text
  textMuted: '#5E6E64',    // Muted Sage Text (WCAG AA on white)
  muted: '#6B7B70',        // Subtle Muted Text
  cream: '#FFFFFF',        // Crisp White (for text/icons on dark green headers)
  black: '#141C16',        // Near-black Charcoal

  // Borders & Dividers
  border: '#E2E8E3',       // Subtle Light Hairline Border
  borderStrong: '#C9D6CC', // Stronger Sage Border

  // Shadows & Glows
  goldGlow: 'rgba(46, 90, 64, 0.18)',
  shadow: '#163020',

  // Tab bar
  tabBg: '#FFFFFF',
};

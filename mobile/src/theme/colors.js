/**
 * Marple Sunset Crimson-Coral-Apricot & Crisp White Design System for SafeCircle
 * Palette: #CA2851 (Berry Crimson) · #FF6766 (Coral) · #FFB173 (Apricot) · #FFE3B3 (Warm Cream) · #FFFFFF (White)
 */

export const lightColors = {
  // Brand Primary & Secondary (Marple)
  primary: '#CA2851',          // Rich Berry Crimson
  primaryLight: '#FFF0F2',     // Soft Coral-Rose Wash
  primaryDark: '#9E1B3D',      // Deep Berry
  secondary: '#FF6766',        // Vibrant Coral Accent
  secondaryLight: '#FFF4EF',   // Warm Peach Blush
  secondaryDark: '#D94342',
  accentWarm: '#FFB173',       // Marple Apricot Highlight
  accentCream: '#FFE3B3',      // Marple Warm Cream

  // Status & Emergency
  emergency: '#CA2851',        // High-Contrast Marple Crimson
  emergencyBg: '#FFF1F2',
  danger: '#D92D4A',
  dangerBg: '#FFF1F2',
  warning: '#C2590A',
  warningBg: '#FFF4E0',        // Warm Cream Tint
  success: '#15803D',
  successBg: '#ECFDF5',
  info: '#1D4ED8',
  infoBg: '#EFF6FF',

  // Neutrals / Crisp White & Pearl Surfaces
  background: '#FAFAFB',       // Clean Modern Pearl White
  surface: '#FFFFFF',          // Pure Crisp White Card Surface
  surfaceSecondary: '#FFF7F3', // Warm Cream-Blush Secondary Surface
  surfaceElevated: '#FFFFFF',
  inputBg: '#F6F4F5',
  card: '#FFFFFF',
  border: '#F0E1E4',           // Subtle Crisp Rose-Slate Border
  divider: '#F3EAEB',

  // Typography (WCAG AA/AAA Contrast on #FFFFFF)
  textPrimary: '#1A1115',      // Crisp Charcoal Espresso
  textSecondary: '#543E46',    // Balanced Slate Plum
  textMuted: '#866D75',        // Refined Muted Taupe
  textInverse: '#FFFFFF',

  // Navigation
  tabBarBg: '#FFFFFF',
  tabBarBorder: '#EFE3E6',
  tabBarActive: '#CA2851',
  tabBarInactive: '#7E676E',

  // Smooth Marple + Crisp White Gradients
  gradientBg: ['#FFFFFF', '#FFF9F6', '#FDF6F7'],
  gradientPrimary: ['#CA2851', '#FF6766'],
  gradientSunset: ['#CA2851', '#FF6766', '#FFB173'],
  gradientDanger: ['#CA2851', '#FF6766'],
  gradientCard: ['#FFFFFF', '#FFF8F2']
};

export const darkColors = {
  // Brand Primary & Secondary (Obsidian + Marple #CA2851 / #FF6766 / #FFB173 / #FFE3B3)
  primary: '#FF6766',          // Luminous Marple Coral
  primaryLight: 'rgba(202, 40, 81, 0.18)',
  primaryDark: '#FFB173',      // Warm Apricot Glow
  secondary: '#CA2851',        // Berry Crimson
  secondaryLight: 'rgba(255, 177, 115, 0.14)',
  secondaryDark: '#9E1B3D',
  accentWarm: '#FFB173',
  accentCream: '#FFE3B3',

  // Status & Emergency
  emergency: '#FF6766',
  emergencyBg: 'rgba(202, 40, 81, 0.18)',
  danger: '#FF6766',
  dangerBg: 'rgba(202, 40, 81, 0.18)',
  warning: '#FFB173',
  warningBg: 'rgba(255, 177, 115, 0.16)',
  success: '#34D399',
  successBg: 'rgba(16, 185, 129, 0.16)',
  info: '#60A5FA',
  infoBg: 'rgba(59, 130, 246, 0.16)',

  // Neutrals / Charcoal Obsidian Surfaces matching the Marple Swatch Canvas
  background: '#161316',
  surface: '#211C20',
  surfaceSecondary: '#2A2328',
  surfaceElevated: '#2F262C',
  inputBg: '#1A1619',
  card: '#211C20',
  border: 'rgba(255, 103, 102, 0.20)',
  divider: 'rgba(255, 177, 115, 0.12)',

  // Typography
  textPrimary: '#FFFFFF',
  textSecondary: '#E3D3D8',
  textMuted: '#A58E96',
  textInverse: '#1A1115',

  // Navigation
  tabBarBg: '#1A1619',
  tabBarBorder: 'rgba(255, 103, 102, 0.18)',
  tabBarActive: '#FF6766',
  tabBarInactive: '#9E8A91',

  // Smooth Marple Gradients
  gradientBg: ['#1C171B', '#161316', '#110E11'],
  gradientPrimary: ['#CA2851', '#FF6766'],
  gradientSunset: ['#CA2851', '#FF6766', '#FFB173'],
  gradientDanger: ['#CA2851', '#FF6766'],
  gradientCard: ['#282024', '#211C20']
};

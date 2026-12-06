/**
 * SafeCircle Editorial Typography System
 * Headings / Display: Plus Jakarta Sans (Google Fonts Specimen clean geometric sans)
 * Body / UI Copy: Source Sans 3 (ultra-legible, warm modernist sans)
 */

export const fontFamilies = {
  displaySemiBold: 'PlusJakartaSans_600SemiBold',
  displayBold: 'PlusJakartaSans_700Bold',
  displayExtraBold: 'PlusJakartaSans_800ExtraBold',
  bodyRegular: 'SourceSans3_400Regular',
  bodyMedium: 'SourceSans3_500Medium',
  bodySemiBold: 'SourceSans3_600SemiBold',
  bodyBold: 'SourceSans3_700Bold'
};

export const typography = {
  h1: {
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.4,
    fontFamily: fontFamilies.displayExtraBold
  },
  h2: {
    fontSize: 22,
    lineHeight: 30,
    letterSpacing: -0.3,
    fontFamily: fontFamilies.displayBold
  },
  h3: {
    fontSize: 18,
    lineHeight: 25,
    letterSpacing: -0.2,
    fontFamily: fontFamilies.displayBold
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fontFamilies.displaySemiBold
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFamilies.bodyRegular
  },
  bodySmall: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: fontFamilies.bodyRegular
  },
  caption: {
    fontSize: 12.5,
    lineHeight: 17,
    fontFamily: fontFamilies.bodySemiBold
  },
  button: {
    fontSize: 15,
    letterSpacing: 0.25,
    fontFamily: fontFamilies.displayBold
  }
};

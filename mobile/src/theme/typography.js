import { Platform } from 'react-native';

const fontFamily = Platform.select({
  ios: 'System',
  android: 'Roboto',
  default: 'sans-serif'
});

export const typography = {
  h1: {
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 36,
    fontFamily
  },
  h2: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 30,
    fontFamily
  },
  h3: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 25,
    fontFamily
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
    fontFamily
  },
  body: {
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
    fontFamily
  },
  bodySmall: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 19,
    fontFamily
  },
  caption: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
    fontFamily
  },
  button: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
    fontFamily
  }
};


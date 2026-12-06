import React, { createContext, useContext, useState, useEffect } from 'react';
import { lightColors, darkColors } from './colors.js';
import { spacing } from './spacing.js';
import { typography } from './typography.js';
import secureStorage from '../services/secureStorage.js';
import { STORAGE_KEYS } from '../constants';

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    secureStorage
      .getItem(STORAGE_KEYS.THEME_PREFERENCE)
      .then((saved) => {
        if (saved === 'light') {
          setIsDark(false);
        } else if (saved === 'dark') {
          setIsDark(true);
        }
      })
      .catch(() => {});
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      secureStorage.setItem(STORAGE_KEYS.THEME_PREFERENCE, next ? 'dark' : 'light').catch(() => {});
      return next;
    });
  };

  const colors = isDark ? darkColors : lightColors;

  return (
    <ThemeContext.Provider
      value={{
        isDark,
        toggleTheme,
        colors,
        spacing,
        typography
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};


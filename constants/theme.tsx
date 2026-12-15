import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { COLORS } from './colors';

const THEME_STORAGE_KEY = 'greenguard_dark_mode';

const DARK_COLORS: typeof COLORS = {
  ...COLORS,
  bg: '#111813',
  bgDark: '#18231B',
  cardBg: '#1C2820',
  surfaceMuted: '#26352B',
  panelBg: 'rgba(28, 40, 32, 0.96)',
  forestSoft: '#263A2B',
  forestBorder: '#405A47',
  text: '#F2F6F2',
  textSecondary: '#C1CEC3',
  textMuted: '#B3C1B5',
  muted: '#A8B7AA',
  border: '#35443A',
  borderStrong: '#4C5D51',
  tabBg: '#18221B',
  amberSoft: '#4B3718',
};

type ThemeContextValue = {
  darkMode: boolean;
  colors: typeof COLORS;
  setDarkMode: (enabled: boolean) => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue>({
  darkMode: false,
  colors: COLORS,
  setDarkMode: async () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [darkMode, setDarkModeState] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((value) => setDarkModeState(value === 'true'))
      .catch(() => undefined);
  }, []);

  const setDarkMode = useCallback(async (enabled: boolean) => {
    setDarkModeState(enabled);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, String(enabled));
    } catch {
      // Keep the in-memory preference active if device storage is unavailable.
    }
  }, []);

  const value = useMemo(
    () => ({ darkMode, colors: darkMode ? DARK_COLORS : COLORS, setDarkMode }),
    [darkMode, setDarkMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  return useContext(ThemeContext);
}

export function useThemeColors() {
  return useAppTheme().colors;
}
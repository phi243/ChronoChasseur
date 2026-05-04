// src/theme/ThemeContext.tsx
import React, { createContext, useContext, useState } from 'react';

type ThemeType = 'dark' | 'light';

interface ThemeColors {
  background: string;
  surface: string;
  text: string;
  textDim: string;
  primary: string;
  border: string;
}

export const THEMES: Record<ThemeType, ThemeColors> = {
  dark: {
    background: '#0B1426',
    surface: '#131F33',
    text: '#FFFFFF',
    textDim: '#4A6B8C',
    primary: '#1D7C4D',
    border: '#1E2F4C',
  },
  light: {
    background: '#FAFAFA',
    surface: '#FFFFFF',
    text: '#1A1A2E',
    textDim: '#888888',
    primary: '#1D9E75',
    border: '#E8E8E8',
  }
};

const ThemeContext = createContext<{
  theme: ThemeType;
  colors: ThemeColors;
  toggleTheme: () => void;
}>({
  theme: 'dark',
  colors: THEMES.dark,
  toggleTheme: () => {},
});

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [theme, setTheme] = useState<ThemeType>('dark');

  const toggleTheme = () => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider value={{ theme, colors: THEMES[theme], toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
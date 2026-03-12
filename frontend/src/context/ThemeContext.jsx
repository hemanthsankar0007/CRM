import { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';

const ThemeContext = createContext(null);

const THEME_KEY = 'klyrocrm_theme';
const LEGACY_THEME_KEYS = ['salesos_theme', 'launchos_theme'];

function getInitialTheme() {
  const stored = localStorage.getItem(THEME_KEY)
    || LEGACY_THEME_KEYS.map((key) => localStorage.getItem(key)).find(Boolean);
  return stored === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);
  const { isAuthenticated } = useAuth();
  const appliedTheme = isAuthenticated ? theme : 'light';

  useEffect(() => {
    const root = document.documentElement;
    if (appliedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(THEME_KEY, theme);
    LEGACY_THEME_KEYS.forEach((key) => localStorage.removeItem(key));
  }, [appliedTheme, theme]);

  const toggleTheme = () => {
    const root = document.documentElement;
    root.classList.add('theme-transitioning');
    setTimeout(() => root.classList.remove('theme-transitioning'), 120);
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider value={{ theme: appliedTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

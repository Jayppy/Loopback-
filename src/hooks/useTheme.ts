import {useEffect, useState} from 'react';
import {ThemeMode} from '../types/commitment';

const THEME_KEY = 'loopback_theme_mode';

export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const stored = localStorage.getItem(THEME_KEY) as ThemeMode | null;
      if (stored === 'light' || stored === 'dark' || stored === 'system') {
        return stored;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const resolvedDark = theme === 'dark' || (theme === 'system' && media.matches);
      root.classList.toggle('dark', resolvedDark);

      const lightHex = '#F8FAFC';
      const darkHex = '#0F172A';
      const metaTags = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
      metaTags.forEach((meta) => {
        if (theme === 'system') {
          const mediaAttr = meta.getAttribute('media') || '';
          meta.content = mediaAttr.includes('dark') ? darkHex : lightHex;
        } else {
          meta.content = resolvedDark ? darkHex : lightHex;
        }
      });
    };

    applyTheme();
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }

    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [theme]);

  return {theme, setTheme};
}

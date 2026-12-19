import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import './ThemeSwitcher.css';

export type ThemeId = 'deep_sea' | 'daylight' | 'aurora';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  shortLabel: string;
  swatch: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: 'deep_sea',
    label: '深海静界',
    shortLabel: '深海',
    swatch: 'linear-gradient(135deg, #091622 0%, #142f44 54%, #5ccfe6 100%)',
  },
  {
    id: 'daylight',
    label: '浅海晨光',
    shortLabel: '晨光',
    swatch: 'linear-gradient(135deg, #f2f6f8 0%, #cfe5ef 52%, #0a8aa6 100%)',
  },
  {
    id: 'aurora',
    label: '极光星夜',
    shortLabel: '极光',
    swatch: 'linear-gradient(135deg, #0d1424 0%, #24355a 52%, #5eead4 100%)',
  },
];

const THEME_STORAGE_KEY = 'quietsea_theme';
const DEFAULT_THEME: ThemeId = 'deep_sea';

function isThemeId(value: unknown): value is ThemeId {
  return value === 'deep_sea' || value === 'daylight' || value === 'aurora';
}

function applyThemeAttribute(theme: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

function readStoredTheme(): ThemeId {
  if (typeof window === 'undefined') {
    return DEFAULT_THEME;
  }
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(raw) ? raw : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function writeStoredTheme(theme: ThemeId): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function useTheme(): {
  theme: ThemeId;
  setTheme: (next: ThemeId) => void;
} {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    const initial = readStoredTheme();
    applyThemeAttribute(initial);
    return initial;
  });

  useEffect(() => {
    applyThemeAttribute(theme);
    writeStoredTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY && isThemeId(event.newValue)) {
        applyThemeAttribute(event.newValue);
        setThemeState(event.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setTheme = useCallback((next: ThemeId) => {
    applyThemeAttribute(next);
    writeStoredTheme(next);
    setThemeState(next);
  }, []);

  return { theme, setTheme };
}

export interface ThemeSwitcherProps {
  theme: ThemeId;
  onChange: (theme: ThemeId) => void;
  className?: string;
}

export function ThemeSwitcher({ theme, onChange, className }: ThemeSwitcherProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % THEME_OPTIONS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = THEME_OPTIONS.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const targetOption = THEME_OPTIONS[nextIndex];
    onChange(targetOption.id);
    const group = event.currentTarget.parentElement;
    const buttons = group?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    buttons?.[nextIndex]?.focus();
  };

  const rootClassName = className ? `theme-switcher ${className}` : 'theme-switcher';

  return (
    <div className={rootClassName} role="radiogroup" aria-label="切换界面主题">
      {THEME_OPTIONS.map((option, index) => {
        const isActive = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={option.label}
            title={option.label}
            tabIndex={isActive ? 0 : -1}
            className={`ts-option${isActive ? ' active' : ''}`}
            data-theme-choice={option.id}
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span
              className="ts-swatch"
              style={{ background: option.swatch }}
              aria-hidden="true"
            />
            <span className="ts-label">{option.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

export default ThemeSwitcher;

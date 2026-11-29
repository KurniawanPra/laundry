'use client';

import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';

function subscribeToThemeChanges(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
  return () => observer.disconnect();
}

function getThemeSnapshot() {
  return document.documentElement.classList.contains('dark');
}

function getServerThemeSnapshot() {
  return false;
}

export default function ThemeToggle({
  className = '',
  showLabel = false,
}: {
  className?: string;
  showLabel?: boolean;
}) {
  const isDark = useSyncExternalStore(
    subscribeToThemeChanges,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );

  function toggleTheme() {
    if (!isDark) {
      document.documentElement.classList.add('dark');
      try {
        localStorage.setItem('theme', 'dark');
      } catch {}
    } else {
      document.documentElement.classList.remove('dark');
      try {
        localStorage.setItem('theme', 'light');
      } catch {}
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
      title={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-neutral-300 px-3 text-neutral-700 transition hover:bg-neutral-100 ${className}`}
    >
      {isDark ? (
        <>
          <Sun size={18} className="text-amber-400" aria-hidden />
          {showLabel && <span className="ml-2 text-sm font-medium">Mode terang</span>}
        </>
      ) : (
        <>
          <Moon size={18} className="text-neutral-700" aria-hidden />
          {showLabel && <span className="ml-2 text-sm font-medium">Mode gelap</span>}
        </>
      )}
    </button>
  );
}

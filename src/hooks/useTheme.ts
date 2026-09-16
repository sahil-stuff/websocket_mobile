import { useSelector } from 'react-redux';
import { RootState } from '../store';

export const useTheme = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  const themeMode = user?.theme || (user as any)?.preferences?.theme || 'dark';
  const isDark = themeMode === 'dark';

  return {
    isDark,
    theme: themeMode,
    colors: {
      bg: isDark ? '#090d16' : '#f8fafc',
      cardBg: isDark ? '#1e293b' : '#ffffff',
      cardBorder: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
      textPrimary: isDark ? '#ffffff' : '#0f172a',
      textSecondary: isDark ? '#94a3b8' : '#475569',
      textMuted: isDark ? '#64748b' : '#94a3b8',
      headerBg: isDark ? '#161c2d' : '#ffffff',
      headerBorder: isDark ? 'rgba(255, 255, 255, 0.06)' : '#e2e8f0',
      inputBg: isDark ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9',
      inputBorder: isDark ? 'rgba(255, 255, 255, 0.1)' : '#cbd5e1',
      rowBorder: isDark ? 'rgba(255, 255, 255, 0.04)' : '#f1f5f9',
      iconBg: isDark ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9',
      iconColor: isDark ? '#cbd5e1' : '#475569',
      subCardBg: isDark ? 'rgba(255, 255, 255, 0.03)' : '#ffffff',
      modalBg: isDark ? '#0f172a' : '#ffffff',
      modalOverlay: isDark ? 'rgba(0,0,0,0.75)' : 'rgba(0,0,0,0.4)',
      accent: '#3b82f6',
      statusBar: (isDark ? 'light-content' : 'dark-content') as 'light-content' | 'dark-content',
    }
  };
};


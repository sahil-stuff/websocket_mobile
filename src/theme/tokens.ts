export const colors = {
  bg: {
    base: '#090d16',
    surface: '#0f172a',
    surfaceRaised: '#1e293b',
    glassBorder: 'rgba(255, 255, 255, 0.1)',
  },
  accent: {
    primary: '#0d59f2',      // electric blue — CTAs, active states
    primaryMuted: '#0d59f233',
    presence: '#22c55e',     // online/emerald
    dating: '#f43f5e',       // rose — dating/alerts
  },
  text: {
    primary: '#f8fafc',
    secondary: '#94a3b8',
    tertiary: '#64748b',
  },
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

export const radius = { sm: 8, md: 14, lg: 20, pill: 999 };

export const typography = {
  display: { family: 'Outfit-SemiBold', size: 28, lineHeight: 34 },
  h1: { family: 'Outfit-Medium', size: 22, lineHeight: 28 },
  body: { family: 'Inter-Regular', size: 15, lineHeight: 22 },
  caption: { family: 'Inter-Regular', size: 12, lineHeight: 16 },
};

export const glass = {
  intensity: 40,
  tint: 'dark' as const,
  borderWidth: 1,
};

export const theme = {
  colors,
  spacing,
  radius,
  typography: {
    ...typography,
    fontFamily: {
      display: 'System',
      body: 'System',
    },
  },
  glass,
};

export default theme;

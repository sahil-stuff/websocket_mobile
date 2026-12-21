import { ASTRA_MAP } from './astraMapTokens';

/**
 * Unified Astra Dark Design System tokens for the entire mobile app.
 * Harmonized with ASTRA_MAP (obsidian canvas, glass surfaces, hairline borders,
 * high-contrast typography, and semantic accents).
 */
export const ASTRA_APP = {
  // Core Obsidian Surfaces
  canvas: ASTRA_MAP.canvas, // #09080f
  canvasAlt: '#0b0d14',
  surface: ASTRA_MAP.surface, // rgba(18, 17, 26, 0.92)
  surfaceSolid: ASTRA_MAP.surfaceSolid, // #12111a
  surfaceRaised: ASTRA_MAP.surfaceRaised, // #1b1926
  surfaceInteractive: '#232033',
  overlay: 'rgba(9, 8, 15, 0.88)',

  // Hairline Borders
  border: ASTRA_MAP.border, // rgba(221, 214, 254, 0.16)
  borderStrong: ASTRA_MAP.borderStrong, // rgba(221, 214, 254, 0.28)
  borderSubtle: 'rgba(221, 214, 254, 0.10)',

  // High-Contrast Typography
  textPrimary: ASTRA_MAP.textPrimary, // #f5f3ff
  textSecondary: ASTRA_MAP.textSecondary, // #c5c1d3
  textMuted: ASTRA_MAP.textMuted, // #9e99b0
  textOnBrand: '#ffffff',

  // Brand & Semantic Accents
  brand: '#6366f1', // Indigo/Violet primary CTA
  brandGlow: 'rgba(99, 102, 241, 0.22)',
  brandText: '#a5b4fc',

  violet: ASTRA_MAP.dating, // #7c3aed
  violetBg: ASTRA_MAP.datingBg,
  violetText: ASTRA_MAP.datingText, // #c4b5fd

  cyan: ASTRA_MAP.event, // #22d3ee
  cyanBg: ASTRA_MAP.eventBg,
  cyanText: ASTRA_MAP.eventText, // #67e8f9

  emerald: ASTRA_MAP.active, // #10b981
  emeraldBg: ASTRA_MAP.activeBg,
  emeraldText: ASTRA_MAP.activeText, // #6ee7b7

  amber: ASTRA_MAP.deal, // #f59e0b
  amberBg: ASTRA_MAP.dealBg,
  amberText: ASTRA_MAP.dealText, // #fcd34d

  rose: ASTRA_MAP.match, // #f43f5e
  roseText: ASTRA_MAP.matchText, // #fda4af

  danger: ASTRA_MAP.danger, // #fb7185
  dangerBg: ASTRA_MAP.dangerBg,

  // Radii & Spacing
  radiusSm: 8,
  radiusCard: 14,
  radiusModal: 20,
  radiusPill: ASTRA_MAP.radiusPill, // 999
} as const;


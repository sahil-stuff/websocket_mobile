export const ASTRA_MAP = {
  // Core Surfaces (01_design_system.md §1)
  canvas: '#09080f',
  surface: 'rgba(18, 17, 26, 0.92)',
  surfaceSolid: '#12111a',
  surfaceRaised: '#1b1926',
  border: 'rgba(221, 214, 254, 0.16)',
  borderStrong: 'rgba(221, 214, 254, 0.28)',

  // Typography
  textPrimary: '#f5f3ff',
  textSecondary: '#c5c1d3',
  textMuted: '#9e99b0',

  // Semantic Category Tokens
  dating: '#7c3aed',
  datingBg: 'rgba(124, 58, 237, 0.16)',
  datingText: '#c4b5fd',
  match: '#f43f5e',
  matchText: '#fda4af',

  event: '#22d3ee',
  eventBg: 'rgba(34, 211, 238, 0.16)',
  eventText: '#67e8f9',

  active: '#10b981',
  activeBg: 'rgba(16, 185, 129, 0.16)',
  activeText: '#6ee7b7',

  deal: '#f59e0b',
  dealBg: 'rgba(245, 158, 11, 0.16)',
  dealText: '#fcd34d',

  hotspot: '#f97316',
  hotspotBg: 'rgba(249, 115, 22, 0.16)',

  danger: '#fb7185',
  dangerBg: 'rgba(251, 113, 133, 0.14)',

  fenceFill: 'rgba(124, 58, 237, 0.12)',
  fenceStroke: 'rgba(167, 139, 250, 0.72)',

  radiusCard: 8,
  radiusPill: 999,
} as const;

export type AstraCategoryKey = 'hotspots' | 'events' | 'deals' | 'dating' | 'users';

export const ASTRA_CATEGORIES: {
  key: AstraCategoryKey;
  label: string;
  icon: string;
  color: string;
  bg: string;
  legacyLayer: string;
}[] = [
  { key: 'hotspots', label: 'Hotspots', icon: 'local-fire-department', color: ASTRA_MAP.hotspot, bg: ASTRA_MAP.hotspotBg, legacyLayer: 'All' },
  { key: 'events', label: 'Events', icon: 'event', color: ASTRA_MAP.event, bg: ASTRA_MAP.eventBg, legacyLayer: 'Events' },
  { key: 'deals', label: 'Deals', icon: 'local-offer', color: ASTRA_MAP.deal, bg: ASTRA_MAP.dealBg, legacyLayer: 'Business' },
  { key: 'dating', label: 'Dating', icon: 'favorite', color: ASTRA_MAP.dating, bg: ASTRA_MAP.datingBg, legacyLayer: 'Dating' },
  { key: 'users', label: 'People', icon: 'group', color: ASTRA_MAP.active, bg: ASTRA_MAP.activeBg, legacyLayer: 'Users' },
];

export function getAstraAccentForType(type?: string): { color: string; bg: string; label: string; icon: string } {
  const t = (type || '').toLowerCase();
  if (t.includes('event')) return { color: ASTRA_MAP.event, bg: ASTRA_MAP.eventBg, label: 'LIVE EVENT', icon: 'event' };
  if (t.includes('dating') || t.includes('match')) return { color: ASTRA_MAP.dating, bg: ASTRA_MAP.datingBg, label: 'DATING', icon: 'favorite' };
  if (t.includes('business') || t.includes('deal') || t.includes('shop')) return { color: ASTRA_MAP.deal, bg: ASTRA_MAP.dealBg, label: 'DEAL / PLACE', icon: 'local-offer' };
  if (t.includes('geofence')) return { color: ASTRA_MAP.datingText, bg: ASTRA_MAP.datingBg, label: 'GEOFENCE', icon: 'radar' };
  return { color: ASTRA_MAP.active, bg: ASTRA_MAP.activeBg, label: 'ACTIVE', icon: 'person-pin-circle' };
}

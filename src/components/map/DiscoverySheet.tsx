import React, { useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ASTRA_MAP, getAstraAccentForType } from '../../theme/astraMapTokens';

type SheetSnap = 'COLLAPSED' | 'PEEK' | 'HALF';
type DiscoveryTab = 'Now' | 'People' | 'Activity' | 'Explore';

export interface DiscoverySheetProps {
  markers: any[];
  discoveryResults: any[];
  activityFeed?: { id: number; emoji: string; text: string; time: string }[];
  mapLoading: boolean;
  mapError?: string | null;
  onRetry?: () => void;
  hidden?: boolean;
  onSelectEntity: (entity: any) => void;
}

export const DiscoverySheet: React.FC<DiscoverySheetProps> = ({
  markers,
  discoveryResults,
  activityFeed = [],
  mapLoading,
  mapError,
  onRetry,
  hidden = false,
  onSelectEntity,
}) => {
  const [snap, setSnap] = useState<SheetSnap>('PEEK');
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('Now');

  const summaryText = useMemo(() => {
    if (mapError) return 'Map sync issue — tap Retry';
    if (mapLoading && markers.length === 0) return 'Syncing nearby activity...';
    const eventCount = markers.filter((m) => String(m.type || '').toLowerCase().includes('event')).length;
    const peopleCount = markers.filter((m) => ['user', 'friend', 'dating'].includes(String(m.type || '').toLowerCase())).length;
    const dealCount = markers.filter((m) => ['business', 'deal'].includes(String(m.type || '').toLowerCase())).length;

    const clauses: string[] = [];
    if (eventCount > 0) clauses.push(`${eventCount} live ${eventCount === 1 ? 'event' : 'events'}`);
    if (discoveryResults.length > 0) clauses.push(`${discoveryResults.length} active ${discoveryResults.length === 1 ? 'match' : 'matches'}`);
    else if (peopleCount > 0) clauses.push(`${peopleCount} ${peopleCount === 1 ? 'person' : 'people'}`);
    if (clauses.length < 2 && dealCount > 0) clauses.push(`${dealCount} ${dealCount === 1 ? 'place' : 'places'}`);

    if (clauses.length === 0) return markers.length > 0 ? `${markers.length} nearby entities` : 'No active entities in this area';
    return `${clauses.slice(0, 2).join(' and ')} nearby`;
  }, [markers, discoveryResults, mapLoading, mapError]);

  const filteredItems = useMemo(() => {
    if (activeTab === 'People') {
      return markers.filter((m) => ['user', 'friend', 'dating'].includes(String(m.type || '').toLowerCase()));
    }
    if (activeTab === 'Now') {
      return markers.filter((m) => ['event', 'events', 'dating', 'user', 'friend'].includes(String(m.type || '').toLowerCase()));
    }
    return markers;
  }, [markers, activeTab]);

  if (hidden) return null;

  const cycleSnap = () => {
    setSnap((prev) => (prev === 'COLLAPSED' ? 'PEEK' : prev === 'PEEK' ? 'HALF' : 'COLLAPSED'));
  };

  return (
    <View style={[s.sheet, snap === 'HALF' && s.sheetHalf]} accessibilityRole="summary">
      {/* Drag / Expand Handle */}
      <TouchableOpacity onPress={cycleSnap} style={s.handleTouch} accessibilityLabel="Toggle discovery sheet size">
        <View style={s.handleBar} />
      </TouchableOpacity>

      {/* HorizonIntelligenceBar */}
      <View style={s.horizonRow}>
        <View style={[s.horizonDot, { backgroundColor: mapError ? ASTRA_MAP.danger : ASTRA_MAP.active }]} />
        <Text style={s.horizonText} numberOfLines={1}>
          {summaryText}
        </Text>
        {mapError && onRetry ? (
          <TouchableOpacity onPress={onRetry} style={s.retryBtn}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={cycleSnap} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <MaterialIcons
              name={snap === 'HALF' ? 'keyboard-arrow-down' : 'keyboard-arrow-up'}
              size={22}
              color={ASTRA_MAP.textSecondary}
            />
          </TouchableOpacity>
        )}
      </View>

      {snap !== 'COLLAPSED' && (
        <>
          {/* Tabs: People / Activity / Now / Explore */}
          <View style={s.tabRow}>
            {(['People', 'Activity', 'Now', 'Explore'] as DiscoveryTab[]).map((tab) => {
              const selected = activeTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => {
                    setActiveTab(tab);
                    if (snap === 'PEEK') setSnap('HALF');
                  }}
                  style={[s.tabBtn, selected && s.tabBtnActive]}
                >
                  <Text style={[s.tabText, selected && s.tabTextActive]}>{tab}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Entity / Activity List */}
          <ScrollView
            style={snap === 'HALF' ? s.listHalf : s.listPeek}
            contentContainerStyle={{ paddingBottom: 12 }}
            showsVerticalScrollIndicator={false}
          >
            {activeTab === 'Activity' ? (
              activityFeed.length === 0 ? (
                <Text style={s.emptyText}>Live activity updates will appear here.</Text>
              ) : (
                activityFeed.map((act) => (
                  <View key={act.id} style={s.entityRow}>
                    <View style={[s.entityIcon, { backgroundColor: ASTRA_MAP.eventBg }]}>
                      <MaterialIcons name="bolt" size={18} color={ASTRA_MAP.event} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.entityTitle} numberOfLines={2}>
                        {act.text}
                      </Text>
                      <Text style={s.entitySub}>{act.time}</Text>
                    </View>
                  </View>
                ))
              )
            ) : filteredItems.length === 0 ? (
              <Text style={s.emptyText}>No matching places or people in this viewport.</Text>
            ) : (
              filteredItems.slice(0, 25).map((item, idx) => {
                const accent = getAstraAccentForType(item.type);
                return (
                  <TouchableOpacity
                    key={String(item.id || item._id || idx)}
                    style={s.entityRow}
                    onPress={() => onSelectEntity(item)}
                  >
                    <View style={[s.entityIcon, { backgroundColor: accent.bg, borderColor: accent.color }]}>
                      <MaterialIcons name={accent.icon as any} size={18} color={accent.color} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.entityTitle} numberOfLines={1}>
                        {item.title || item.name || 'Nearby Place'}
                      </Text>
                      <Text style={s.entitySub} numberOfLines={1}>
                        {item.subtitle || item.category || accent.label}
                      </Text>
                    </View>
                    <View style={[s.badge, { borderColor: accent.color, backgroundColor: accent.bg }]}>
                      <Text style={[s.badgeText, { color: accent.color }]}>
                        {item.type === 'event' ? 'LIVE' : item.type === 'dating' ? 'MATCH' : 'VIEW'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderTopWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    paddingHorizontal: 14,
    paddingBottom: 10,
    zIndex: 25,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 12,
  },
  sheetHalf: {
    maxHeight: '52%',
  },
  handleTouch: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(221, 214, 254, 0.28)',
  },
  horizonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 8,
  },
  horizonDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  horizonText: {
    flex: 1,
    color: ASTRA_MAP.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.dangerBg,
    borderWidth: 1,
    borderColor: ASTRA_MAP.danger,
  },
  retryText: {
    color: ASTRA_MAP.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: ASTRA_MAP.border,
    marginBottom: 8,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: ASTRA_MAP.event,
  },
  tabText: {
    color: ASTRA_MAP.textMuted,
    fontSize: 12.5,
    fontWeight: '600',
  },
  tabTextActive: {
    color: ASTRA_MAP.textPrimary,
  },
  listPeek: {
    maxHeight: 118,
  },
  listHalf: {
    maxHeight: 260,
  },
  entityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(221,214,254,0.08)',
  },
  entityIcon: {
    width: 36,
    height: 36,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entityTitle: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  entitySub: {
    color: ASTRA_MAP.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: ASTRA_MAP.radiusPill,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  emptyText: {
    color: ASTRA_MAP.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
    paddingVertical: 14,
  },
});

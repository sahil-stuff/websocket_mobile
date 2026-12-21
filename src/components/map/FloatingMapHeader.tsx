import React from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ASTRA_MAP, ASTRA_CATEGORIES, AstraCategoryKey } from '../../theme/astraMapTokens';

export interface FloatingMapHeaderProps {
  searchQuery: string;
  onSearchTextChange: (text: string) => void;
  onSubmitSearch: () => void;
  onFocusSearch: () => void;
  onClearSearch?: () => void;
  showSuggestions: boolean;
  recentSearches: string[];
  searchResults: any[];
  onSelectSuggestion: (item: any) => void;
  ghostMode: boolean;
  ghostPending?: boolean;
  onToggleGhostMode: () => void;
  onRecenter: () => void;
  connectionState?: 'connected' | 'reconnecting' | 'offline';
  enabledCategories: Set<AstraCategoryKey>;
  onToggleCategory: (key: AstraCategoryKey) => void;
  categoryCounts?: Partial<Record<AstraCategoryKey, number>>;
}

export const FloatingMapHeader: React.FC<FloatingMapHeaderProps> = ({
  searchQuery,
  onSearchTextChange,
  onSubmitSearch,
  onFocusSearch,
  onClearSearch,
  showSuggestions,
  recentSearches,
  searchResults,
  onSelectSuggestion,
  ghostMode,
  ghostPending = false,
  onToggleGhostMode,
  onRecenter,
  connectionState = 'connected',
  enabledCategories,
  onToggleCategory,
  categoryCounts = {},
}) => {
  const connColor =
    connectionState === 'connected'
      ? ASTRA_MAP.active
      : connectionState === 'reconnecting'
      ? ASTRA_MAP.deal
      : ASTRA_MAP.danger;

  return (
    <View style={s.wrapper} pointerEvents="box-none">
      {/* Top Glass Header Row */}
      <View style={s.headerGlass}>
        <View style={s.searchBox}>
          <MaterialIcons name="search" size={18} color={ASTRA_MAP.textMuted} />
          <TextInput
            accessibilityLabel="Search map places"
            style={s.searchInput}
            placeholder="Search places..."
            placeholderTextColor={ASTRA_MAP.textMuted}
            value={searchQuery}
            onChangeText={onSearchTextChange}
            onSubmitEditing={onSubmitSearch}
            onFocus={onFocusSearch}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && onClearSearch && (
            <TouchableOpacity onPress={onClearSearch} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialIcons name="close" size={16} color={ASTRA_MAP.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={s.controls}>
          {/* Live Status Dot */}
          <View style={s.statusPill} accessibilityLabel={`Connection ${connectionState}`}>
            <View style={[s.statusDot, { backgroundColor: connColor }]} />
            <Text style={s.statusText}>{ghostMode ? 'Ghost' : 'Live'}</Text>
          </View>

          {/* Ghost Mode Toggle Button (44px hit target) */}
          <TouchableOpacity
            onPress={onToggleGhostMode}
            disabled={ghostPending}
            accessibilityRole="switch"
            accessibilityState={{ checked: ghostMode }}
            accessibilityLabel="Toggle Ghost Mode"
            style={[s.iconBtn, ghostMode && s.iconBtnGhostActive]}
          >
            <MaterialIcons
              name={ghostMode ? 'visibility-off' : 'visibility'}
              size={18}
              color={ghostMode ? ASTRA_MAP.datingText : ASTRA_MAP.textSecondary}
            />
          </TouchableOpacity>

          {/* GPS Recenter Button */}
          <TouchableOpacity
            onPress={onRecenter}
            accessibilityLabel="Recenter map to my location"
            style={s.iconBtn}
          >
            <MaterialIcons name="my-location" size={18} color={ASTRA_MAP.event} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search Suggestions Dropdown */}
      {showSuggestions && (searchQuery.trim() === '' ? recentSearches.length > 0 : searchResults.length > 0) && (
        <View style={s.suggestionsCard}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 190 }}>
            {searchQuery.trim() === ''
              ? recentSearches.map((item, idx) => (
                  <TouchableOpacity
                    key={`recent-${idx}`}
                    style={s.suggestionRow}
                    onPress={() => {
                      onSearchTextChange(item);
                      onSelectSuggestion(item);
                    }}
                  >
                    <MaterialIcons name="history" size={17} color={ASTRA_MAP.textMuted} />
                    <Text style={s.suggestionTitle} numberOfLines={1}>
                      {item}
                    </Text>
                  </TouchableOpacity>
                ))
              : searchResults.slice(0, 8).map((item, idx) => (
                  <TouchableOpacity
                    key={`res-${item.place_id || item._id || idx}`}
                    style={s.suggestionRow}
                    onPress={() => onSelectSuggestion(item)}
                  >
                    <MaterialIcons name="location-on" size={17} color={ASTRA_MAP.event} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.suggestionTitle} numberOfLines={1}>
                        {item.name || item.display_name?.split(',')[0] || 'Place'}
                      </Text>
                      {!!item.display_name && (
                        <Text style={s.suggestionSub} numberOfLines={1}>
                          {item.display_name}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                ))}
          </ScrollView>
        </View>
      )}

      {/* Multi-Select CategoryToolbar cleanly stacked below Header (zero overlap) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.toolbarRow}
        style={s.toolbarScroll}
      >
        {ASTRA_CATEGORIES.map((cat) => {
          const active = enabledCategories.has(cat.key);
          const count = categoryCounts[cat.key];
          return (
            <TouchableOpacity
              key={cat.key}
              onPress={() => onToggleCategory(cat.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${cat.label} filter`}
              style={[
                s.catChip,
                active && {
                  backgroundColor: cat.bg,
                  borderColor: cat.color,
                },
              ]}
            >
              <MaterialIcons name={cat.icon as any} size={15} color={active ? cat.color : ASTRA_MAP.textMuted} />
              <Text style={[s.catLabel, active && { color: ASTRA_MAP.textPrimary, fontWeight: '700' }]}>
                {cat.label}
              </Text>
              {typeof count === 'number' && count > 0 && (
                <View style={[s.countDot, { backgroundColor: active ? cat.color : ASTRA_MAP.surfaceRaised }]}>
                  <Text style={[s.countText, active && { color: '#09080f' }]}>{count > 99 ? '99+' : count}</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const s = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    zIndex: 30,
  },
  headerGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ASTRA_MAP.surface,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
  },
  searchBox: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
  },
  searchInput: {
    flex: 1,
    color: ASTRA_MAP.textPrimary,
    fontSize: 14,
    paddingVertical: 0,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnGhostActive: {
    backgroundColor: ASTRA_MAP.datingBg,
    borderColor: ASTRA_MAP.dating,
  },
  suggestionsCard: {
    marginTop: 6,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    overflow: 'hidden',
    elevation: 10,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: ASTRA_MAP.border,
  },
  suggestionTitle: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  suggestionSub: {
    color: ASTRA_MAP.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
  toolbarScroll: {
    marginTop: 8,
  },
  toolbarRow: {
    gap: 8,
    paddingRight: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.surface,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  catLabel: {
    color: ASTRA_MAP.textSecondary,
    fontSize: 12.5,
    fontWeight: '500',
  },
  countDot: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    minWidth: 18,
    alignItems: 'center',
  },
  countText: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 10.5,
    fontWeight: '700',
  },
});

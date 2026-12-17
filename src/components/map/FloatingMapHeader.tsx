import React from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { GhostModeBanner } from './GhostModeBanner';

export interface LayerFilterItem {
  label: string;
  icon: string;
  color: string;
  activeBg?: string;
}

export interface FloatingMapHeaderProps {
  colors: {
    cardBg: string;
    cardBorder: string;
    modalBg: string;
    rowBorder: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
  };
  searchQuery: string;
  onSearchTextChange: (text: string) => void;
  onSubmitSearch: () => void;
  onFocusSearch: () => void;
  hasDestination: boolean;
  onNavigatePress: () => void;
  showSuggestions: boolean;
  recentSearches: string[];
  searchResults: any[];
  onSelectSuggestion: (item: any) => void;
  layerFilters: LayerFilterItem[];
  activeLayer: string;
  onSelectLayer: (label: string) => void;
}

export const FloatingMapHeader: React.FC<FloatingMapHeaderProps> = ({
  colors,
  searchQuery,
  onSearchTextChange,
  onSubmitSearch,
  onFocusSearch,
  hasDestination,
  onNavigatePress,
  showSuggestions,
  recentSearches,
  searchResults,
  onSelectSuggestion,
  layerFilters,
  activeLayer,
  onSelectLayer,
}) => {
  const showRecent = searchQuery.trim() === '' && recentSearches.length > 0;
  const showResults = searchQuery.trim() !== '' && searchResults.length > 0;

  return (
    <SafeAreaView style={styles.topOverlay} pointerEvents="box-none">
      <GhostModeBanner />

      <View style={styles.searchWrapper}>
        <View style={[styles.searchContainer, { backgroundColor: colors.cardBg, borderColor: colors.cardBorder }]}>
          <MaterialIcons name="search" size={20} color={colors.textMuted} />
          <TextInput
            accessibilityLabel="Search map"
            style={[styles.searchInput, { color: colors.textPrimary }]}
            placeholder="Search places..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={onSearchTextChange}
            onSubmitEditing={onSubmitSearch}
            onFocus={onFocusSearch}
          />
          {hasDestination && (
            <TouchableOpacity onPress={onNavigatePress} style={styles.directionsBtn} accessibilityLabel="Start navigation">
              <MaterialIcons name="directions" size={24} color="#38bdf8" />
            </TouchableOpacity>
          )}
        </View>

        {showSuggestions && (showRecent || showResults) && (
          <View style={[styles.suggestionsDropdown, { backgroundColor: colors.modalBg, borderColor: colors.cardBorder }]}>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.suggestionsScroll}>
              {showRecent
                ? recentSearches.map((item, idx) => (
                    <TouchableOpacity
                      key={`recent-${idx}`}
                      style={[styles.suggestionItem, { borderBottomColor: colors.rowBorder }]}
                      onPress={() => onSelectSuggestion(item)}
                    >
                      <MaterialIcons name="history" size={20} color={colors.textMuted} />
                      <View style={styles.suggestionTextWrap}>
                        <Text style={[styles.suggestionTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                          {item}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))
                : searchResults.map((item, idx) => (
                    <TouchableOpacity
                      key={`result-${item.place_id || idx}`}
                      style={[styles.suggestionItem, { borderBottomColor: colors.rowBorder }]}
                      onPress={() => onSelectSuggestion(item)}
                    >
                      <MaterialIcons name="location-on" size={20} color={colors.textMuted} />
                      <View style={styles.suggestionTextWrap}>
                        <Text style={[styles.suggestionTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                          {item.name || item.display_name?.split(',')[0] || 'Unknown Place'}
                        </Text>
                        <Text style={[styles.suggestionSub, { color: colors.textSecondary }]} numberOfLines={1}>
                          {item.display_name}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
            </ScrollView>
          </View>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.layerRow}>
        {layerFilters.map((f) => {
          const isSelected = activeLayer === f.label;
          const activeColor = f.activeBg && f.activeBg !== 'transparent' ? f.activeBg : '#0284c7';
          return (
            <TouchableOpacity
              key={f.label}
              onPress={() => onSelectLayer(f.label)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${f.label} map filter`}
              style={[
                styles.layerChip,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
                isSelected && { backgroundColor: activeColor, borderColor: activeColor },
              ]}
            >
              <MaterialIcons name={f.icon as any} size={14} color={isSelected ? '#ffffff' : f.color} />
              <Text
                style={[
                  styles.layerChipText,
                  { color: colors.textSecondary },
                  isSelected && styles.layerChipTextActive,
                ]}
              >
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  topOverlay: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, paddingTop: 10 },
  searchWrapper: { position: 'relative', zIndex: 20 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 15 },
  directionsBtn: { padding: 4 },
  suggestionsDropdown: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  suggestionsScroll: { maxHeight: 200 },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  suggestionTextWrap: { marginLeft: 10, flex: 1 },
  suggestionTitle: { fontSize: 14, fontWeight: '600' },
  suggestionSub: { fontSize: 12, marginTop: 2 },
  layerRow: { gap: 8, paddingVertical: 10 },
  layerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  layerChipText: { fontSize: 12, fontWeight: '600' },
  layerChipTextActive: { color: '#ffffff', fontWeight: 'bold' },
});


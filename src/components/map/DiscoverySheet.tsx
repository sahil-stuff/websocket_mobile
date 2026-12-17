import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

export interface DiscoverySheetProps {
  markers: any[];
  discoveryResults: any[];
  mapLoading: boolean;
  onSelectEntity: (entity: any) => void;
}

export const DiscoverySheet: React.FC<DiscoverySheetProps> = ({
  markers,
  discoveryResults,
  mapLoading,
  onSelectEntity,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!mapLoading && markers.length === 0 && discoveryResults.length === 0) {
    return null;
  }

  const canExpand = markers.length > 0;

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.pill}
        onPress={() => canExpand && setExpanded((prev) => !prev)}
        activeOpacity={canExpand ? 0.85 : 1}
        accessibilityRole="button"
        accessibilityLabel={`${markers.length} nearby map entities`}
        accessibilityState={{ expanded: canExpand ? expanded : false }}
      >
        <MaterialIcons name="people" size={14} color="#38bdf8" />
        <Text style={styles.pillText}>
          {mapLoading ? 'Syncing…' : `${markers.length} nearby`}
          {discoveryResults.length > 0 ? ` · ${discoveryResults.length} matches` : ''}
        </Text>
        {canExpand && (
          <MaterialIcons name={expanded ? 'expand-less' : 'expand-more'} size={16} color="#94a3b8" />
        )}
      </TouchableOpacity>

      {expanded && canExpand && (
        <View style={styles.drawer}>
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {markers.slice(0, 12).map((item, idx) => (
              <TouchableOpacity
                key={String(item.id ?? item._id ?? idx)}
                style={styles.row}
                onPress={() => {
                  setExpanded(false);
                  onSelectEntity(item);
                }}
              >
                <View style={styles.rowIcon}>
                  <MaterialIcons name="place" size={15} color="#38bdf8" />
                </View>
                <View style={styles.rowMeta}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {item.title || item.name || 'Nearby Entity'}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {item.subtitle || item.category || item.type || 'Map entity'}
                  </Text>
                </View>
                <MaterialIcons name="chevron-right" size={18} color="#64748b" />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 192,
    left: 16,
    zIndex: 15,
    maxWidth: 280,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  pillText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '600',
  },
  drawer: {
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    overflow: 'hidden',
  },
  list: {
    maxHeight: 220,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.12)',
    gap: 8,
  },
  rowIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMeta: { flex: 1 },
  rowTitle: { color: '#f8fafc', fontSize: 13, fontWeight: '600' },
  rowSub: { color: '#94a3b8', fontSize: 11, marginTop: 1 },
});


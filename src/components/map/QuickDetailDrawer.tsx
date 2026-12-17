import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

export interface QuickDetailDrawerProps {
  selectedCard: any | null;
  markerColor: string;
  categoryEmoji: string;
  distanceLabel: string | null;
  isSaved: boolean;
  onDismiss: () => void;
  onOpenDetails: (card: any) => void;
  onOpenIrcChat: (card: any) => void;
  onSetRouteOrigin: (card: any) => void;
  onToggleSave: (id: string) => void;
  onRouteTo: (card: any) => void;
}

export const QuickDetailDrawer: React.FC<QuickDetailDrawerProps> = ({
  selectedCard,
  markerColor,
  categoryEmoji,
  distanceLabel,
  isSaved,
  onDismiss,
  onOpenDetails,
  onOpenIrcChat,
  onSetRouteOrigin,
  onToggleSave,
  onRouteTo,
}) => {
  if (!selectedCard) return null;

  const isEvent = Boolean(
    selectedCard.type === 'event' || selectedCard.raw?.type === 'event' || selectedCard.raw?.startDate
  );

  return (
    <View style={styles.organicCardContainer}>
      <View style={styles.organicPlaceCard}>
        <TouchableOpacity
          style={styles.locationCardHeader}
          onPress={() => onOpenDetails(selectedCard)}
          activeOpacity={0.8}
        >
          <View style={styles.locationCardLeft}>
            <View style={[styles.locationIconBox, { backgroundColor: markerColor }]}>
              <Text style={styles.emojiText}>{categoryEmoji}</Text>
            </View>
            <View style={styles.metaWrap}>
              <Text style={styles.locationCardTitle} numberOfLines={1}>
                {selectedCard.title || selectedCard.name || 'Map Entity'}
              </Text>
              <Text style={styles.locationCardSub} numberOfLines={1}>
                {selectedCard.subtitle || 'Tap to view details'}
                {distanceLabel ? ` • ${distanceLabel}` : ''}
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onDismiss} style={styles.dismissBtn} accessibilityLabel="Dismiss detail drawer">
            <MaterialIcons name="close" size={16} color="#94a3b8" />
          </TouchableOpacity>
        </TouchableOpacity>

        <TouchableOpacity style={styles.organicPlusCodeRow} onPress={() => onOpenDetails(selectedCard)}>
          <MaterialIcons name="grid-on" size={16} color="#64748b" />
          <Text style={styles.organicPlusCodeText}>
            {isEvent ? 'Live Event' : selectedCard.category || 'Map Location'}
          </Text>
          <Text style={styles.detailsCta}>
            {isEvent ? 'View full event →' : 'Tap for details →'}
          </Text>
        </TouchableOpacity>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.organicPlaceActionBtn, styles.ircBtn]}
            onPress={() => onOpenIrcChat(selectedCard)}
          >
            <MaterialIcons name="forum" size={18} color="#38bdf8" />
            <Text style={[styles.organicPlaceActionText, styles.ircText]}>IRC CHAT</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.organicPlaceActionBtn} onPress={() => onSetRouteOrigin(selectedCard)}>
            <MaterialIcons name="my-location" size={18} color="#38bdf8" />
            <Text style={styles.organicPlaceActionText}>ROUTE FROM</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.organicPlaceActionBtn}
            onPress={() => {
              const cardId = selectedCard.id ?? selectedCard._id;
              if (cardId != null) onToggleSave(String(cardId));
            }}
          >
            <MaterialIcons
              name={isSaved ? 'star' : 'star-border'}
              size={18}
              color={isSaved ? '#f59e0b' : '#94a3b8'}
            />
            <Text style={styles.organicPlaceActionText}>{isSaved ? 'SAVED' : 'SAVE'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.organicPlaceActionBtn, styles.organicRouteToBtn]}
            onPress={() => onRouteTo(selectedCard)}
          >
            <MaterialIcons name="navigation" size={18} color="#ffffff" />
            <Text style={[styles.organicPlaceActionText, styles.routeToText]}>ROUTE TO</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  organicCardContainer: { position: 'absolute', bottom: 20, left: 16, right: 16, zIndex: 25 },
  organicPlaceCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    gap: 10,
  },
  locationCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  locationCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  locationIconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 18 },
  metaWrap: { flex: 1 },
  locationCardTitle: { color: '#f8fafc', fontSize: 16, fontWeight: '700' },
  locationCardSub: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  dismissBtn: { padding: 6 },
  organicPlusCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.14)',
  },
  organicPlusCodeText: { color: '#94a3b8', fontSize: 12 },
  detailsCta: { color: '#38bdf8', fontSize: 12, marginLeft: 'auto', fontWeight: '600' },
  actionsRow: { gap: 8, paddingTop: 4 },
  organicPlaceActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  ircBtn: { backgroundColor: 'rgba(56, 189, 248, 0.15)', borderColor: '#38bdf8' },
  ircText: { color: '#38bdf8', fontWeight: 'bold' },
  organicPlaceActionText: { color: '#e2e8f0', fontSize: 12, fontWeight: '600' },
  organicRouteToBtn: { backgroundColor: '#0284c7', borderColor: '#38bdf8' },
  routeToText: { color: '#ffffff', fontWeight: 'bold' },
});


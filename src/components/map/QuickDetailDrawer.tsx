import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ASTRA_MAP, getAstraAccentForType } from '../../theme/astraMapTokens';

export interface QuickDetailDrawerProps {
  entity: any;
  onClose: () => void;
  onNavigateTo: (entity: any) => void;
  onPrimaryAction?: (entity: any) => void;
  primaryActionLabel?: string;
  onOpenChat?: (entity: any) => void;
  onSetRouteOrigin?: (entity: any) => void;
  onOpenDetails?: (entity: any) => void;
  onSave?: (entity: any) => void;
  isSaved?: boolean;
}

export interface DatingPinPrivacyView {
  isDating: boolean;
  coordsText: string | null;
  canNavigate: boolean;
  approximateDistance: string | null;
}

export function getDatingPinPrivacy(entity: any): DatingPinPrivacyView {
  const isDating = String(entity?.type || '').toLowerCase().includes('dating');
  if (isDating) {
    const distMeters = entity?.distance ?? entity?.raw?.distance;
    const approx =
      entity?.distanceText ||
      entity?.raw?.distanceText ||
      (typeof distMeters === 'number' && Number.isFinite(distMeters)
        ? `${Math.max(1, Math.round(distMeters / 1000))} km away (approx)`
        : 'Nearby (approximate area)');
    return {
      isDating: true,
      coordsText: null,
      canNavigate: false,
      approximateDistance: approx,
    };
  }
  const coordsText =
    typeof entity?.latitude === 'number' && typeof entity?.longitude === 'number'
      ? `${entity.latitude.toFixed(4)}, ${entity.longitude.toFixed(4)}`
      : null;
  return {
    isDating: false,
    coordsText,
    canNavigate: true,
    approximateDistance: null,
  };
}

export const QuickDetailDrawer: React.FC<QuickDetailDrawerProps> = ({
  entity,
  onClose,
  onNavigateTo,
  onPrimaryAction,
  primaryActionLabel,
  onOpenChat,
  onSetRouteOrigin,
  onOpenDetails,
  onSave,
  isSaved = false,
}) => {
  if (!entity) return null;

  const accent = getAstraAccentForType(entity.type);
  const title = entity.title || entity.name || 'Selected Location';
  const subtitle = entity.subtitle || entity.raw?.address?.formatted || entity.raw?.category || accent.label;
  const privacyView = getDatingPinPrivacy(entity);

  const defaultPrimaryLabel =
    primaryActionLabel ||
    (String(entity.type || '').toLowerCase().includes('event')
      ? 'RSVP'
      : privacyView.isDating
      ? 'View Profile'
      : 'Navigate');

  const handlePrimaryPress = () => {
    if (onPrimaryAction) return onPrimaryAction(entity);
    if (privacyView.isDating) {
      return onOpenDetails ? onOpenDetails(entity) : onClose();
    }
    return onNavigateTo(entity);
  };

  return (
    <View style={s.drawer} accessibilityRole="summary">
      {/* Header Row */}
      <View style={s.headerRow}>
        <View style={[s.badge, { backgroundColor: accent.bg, borderColor: accent.color }]}>
          <MaterialIcons name={accent.icon as any} size={14} color={accent.color} />
          <Text style={[s.badgeText, { color: accent.color }]}>{accent.label}</Text>
        </View>
        {(entity.isApproximate || privacyView.isDating) && (
          <View style={s.approxPill}>
            <Text style={s.approxText}>Approximate area</Text>
          </View>
        )}
        <View style={{ flex: 1 }} />
        <TouchableOpacity onPress={onClose} style={s.closeBtn} accessibilityLabel="Close details">
          <MaterialIcons name="close" size={18} color={ASTRA_MAP.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Title & Metadata (Wraps cleanly, zero truncation) */}
      <Text style={s.title}>{title}</Text>
      <Text style={s.subtitle} numberOfLines={2}>
        {subtitle}
      </Text>
      {(privacyView.coordsText || privacyView.approximateDistance) && (
        <View style={s.metaRow}>
          <MaterialIcons name="place" size={14} color={ASTRA_MAP.textMuted} />
          <Text style={s.metaText}>{privacyView.coordsText || privacyView.approximateDistance}</Text>
        </View>
      )}

      {/* Non-clipped Responsive Action Bar (2-row flex layout, never overflows horizontally) */}
      <View style={s.primaryActions}>
        <TouchableOpacity
          style={[s.primaryBtn, { backgroundColor: accent.color }]}
          onPress={handlePrimaryPress}
        >
          <MaterialIcons
            name={defaultPrimaryLabel === 'Navigate' ? 'directions' : 'check-circle'}
            size={17}
            color="#09080f"
          />
          <Text style={s.primaryBtnText}>{defaultPrimaryLabel}</Text>
        </TouchableOpacity>

        {privacyView.canNavigate && defaultPrimaryLabel !== 'Navigate' && (
          <TouchableOpacity style={s.secondaryBtn} onPress={() => onNavigateTo(entity)}>
            <MaterialIcons name="directions" size={17} color={ASTRA_MAP.textPrimary} />
            <Text style={s.secondaryBtnText}>Navigate</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={s.utilityRow}>
        {onOpenChat && (
          <TouchableOpacity style={s.utilityBtn} onPress={() => onOpenChat(entity)}>
            <MaterialIcons name="chat-bubble-outline" size={15} color={ASTRA_MAP.textSecondary} />
            <Text style={s.utilityText}>IRC Chat</Text>
          </TouchableOpacity>
        )}
        {onSetRouteOrigin && (
          <TouchableOpacity style={s.utilityBtn} onPress={() => onSetRouteOrigin(entity)}>
            <MaterialIcons name="my-location" size={15} color={ASTRA_MAP.event} />
            <Text style={s.utilityText}>Route From</Text>
          </TouchableOpacity>
        )}
        {onSave && (
          <TouchableOpacity style={s.utilityBtn} onPress={() => onSave(entity)}>
            <MaterialIcons name={isSaved ? 'bookmark' : 'bookmark-border'} size={15} color={isSaved ? ASTRA_MAP.deal : ASTRA_MAP.textSecondary} />
            <Text style={s.utilityText}>{isSaved ? 'Saved' : 'Save'}</Text>
          </TouchableOpacity>
        )}
        {onOpenDetails && (
          <TouchableOpacity style={s.utilityBtn} onPress={() => onOpenDetails(entity)}>
            <MaterialIcons name="info-outline" size={15} color={ASTRA_MAP.textSecondary} />
            <Text style={s.utilityText}>Details</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  drawer: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 14,
    backgroundColor: ASTRA_MAP.surfaceSolid,
    borderRadius: ASTRA_MAP.radiusCard,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
    padding: 16,
    zIndex: 35,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: ASTRA_MAP.radiusPill,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  approxPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: ASTRA_MAP.radiusPill,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  approxText: {
    color: ASTRA_MAP.textMuted,
    fontSize: 11,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 23,
  },
  subtitle: {
    color: ASTRA_MAP.textSecondary,
    fontSize: 13.5,
    marginTop: 4,
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
  },
  metaText: {
    color: ASTRA_MAP.textMuted,
    fontSize: 12,
  },
  primaryActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: ASTRA_MAP.radiusCard,
  },
  primaryBtnText: {
    color: '#09080f',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: ASTRA_MAP.surfaceRaised,
    borderWidth: 1,
    borderColor: ASTRA_MAP.borderStrong,
  },
  secondaryBtnText: {
    color: ASTRA_MAP.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  utilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  utilityBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    borderRadius: ASTRA_MAP.radiusCard,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: ASTRA_MAP.border,
  },
  utilityText: {
    color: ASTRA_MAP.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
});

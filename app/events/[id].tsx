import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ActivityIndicator,
  TouchableOpacity, Image, ScrollView, StatusBar
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSelector } from 'react-redux';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { eventsApi } from '../../src/services/locationApi';
import { useToast } from '../../src/context/ToastContext';
import { useTheme } from '../../src/hooks/useTheme';
import { useUserProfileNavigation } from '../../src/hooks/useUserProfileNavigation';
import { ModalWrapper } from '../../src/components/ui/ModalWrapper';
import { RootState } from '../../src/store';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { colors } = useTheme();
  const { showSuccess, showError } = useToast();
  const { navigateToProfile, resolveTarget } = useUserProfileNavigation();
  const authUser = useSelector((state: RootState) => state.auth.user);

  const [event, setEvent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [attendees, setAttendees] = useState<any[]>([]);
  const [loadingAttendees, setLoadingAttendees] = useState(false);
  const [showAttendeesModal, setShowAttendeesModal] = useState(false);

  useEffect(() => {
    fetchEvent();
  }, [id]);

  const fetchEvent = async () => {
    try {
      const res = await eventsApi.getById(id as string);
      const data = res.data || res;
      setEvent(data);
      if (data?.attendees && Array.isArray(data.attendees) && data.attendees.length > 0 && typeof data.attendees[0] === 'object') {
        setAttendees(data.attendees);
      } else if (data?._id || id) {
        fetchAttendees(data?._id || (id as string));
      }
    } catch (err) {
      showError('Failed to load event details');
    } finally {
      setLoading(false);
    }
  };

  const fetchAttendees = async (eventId?: string) => {
    const targetId = eventId || event?._id || (id as string);
    if (!targetId) return;
    try {
      setLoadingAttendees(true);
      const res = await eventsApi.getAttendees(targetId);
      const list = res.data?.attendees || res.attendees || (Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []));
      setAttendees(list);
    } catch (e) {
      // Fall back to event.attendees if available
      if (event?.attendees && Array.isArray(event.attendees)) {
        setAttendees(event.attendees);
      }
    } finally {
      setLoadingAttendees(false);
    }
  };

  const handleRSVP = async () => {
    try {
      await eventsApi.rsvp(id as string);
      showSuccess('RSVP recorded!');
      fetchEvent();
      fetchAttendees(event?._id || (id as string));
    } catch (err) {
      showError('Could not RSVP');
    }
  };

  const handleOpenAttendees = () => {
    if (attendees.length === 0 && (event?._id || id)) {
      fetchAttendees(event?._id || (id as string));
    }
    setShowAttendeesModal(true);
  };

  // ─── Identity Helpers ───────────────────────────────────────────────────────

  const isAnonymousAttendee = (att: any): boolean => {
    if (!att) return true;
    if (att.anonymous === true || att.isAnonymous === true) return true;
    if (typeof att.displayName === 'string' && att.displayName.trim().toLowerCase() === 'anonymous') return true;
    if (typeof att.name === 'string' && att.name.trim().toLowerCase() === 'anonymous') return true;
    return false;
  };

  const resolveAttendeeIdentity = (att: any) => {
    if (isAnonymousAttendee(att)) {
      return { isAnon: true, isSelf: false, target: null, name: 'Anonymous Attendee', handle: null, avatar: null, userId: null };
    }

    // Do NOT use att._id as user ID since att._id represents the EventRSVP record document ID.
    // User identity is found on att.user?.handle, att.handle, att.user?._id, or att.userId.
    let rawHandle: string | undefined;
    const candidateHandle = att.user?.handle || att.handle;
    if (typeof candidateHandle === 'string') {
      const trimmed = candidateHandle.trim().replace(/^@+/, '');
      if (trimmed.length > 0 && /^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
        rawHandle = trimmed;
      }
    }

    let userId: string | undefined;
    const candidateId = att.user?._id || att.userId || (typeof att === 'string' ? att : undefined);
    if (typeof candidateId === 'string') {
      const trimmed = candidateId.trim();
      if (/^[a-fA-F0-9]{24}$/.test(trimmed)) {
        userId = trimmed;
      }
    }

    const isSelf = Boolean(
      (userId && authUser?._id && userId === authUser._id) ||
      (rawHandle && authUser?.handle && rawHandle.toLowerCase() === authUser.handle.toLowerCase())
    );

    const targetCandidate = isSelf
      ? (authUser || { handle: authUser?.handle, _id: authUser?._id })
      : (rawHandle ? { handle: rawHandle, _id: userId } : (userId ? { _id: userId } : null));
    const resolvedTarget = targetCandidate ? resolveTarget(targetCandidate) : null;
    const displayName = isSelf
      ? `${authUser?.name || 'You'} (You)`
      : (att.displayName || att.user?.name || att.name || (rawHandle ? `@${rawHandle}` : 'Attendee'));
    const avatar = isSelf ? authUser?.avatar : (att.avatarUrl || att.avatar || att.user?.avatar);
    const handleStr = isSelf ? authUser?.handle : rawHandle;

    return { isAnon: false, isSelf, target: resolvedTarget, name: displayName, handle: handleStr, avatar, userId };
  };

  const handleNavigateToAttendee = (att: any) => {
    const { isAnon, isSelf, target, handle: validHandle, userId: validUserId } = resolveAttendeeIdentity(att);
    if (isAnon || !target) return;
    setShowAttendeesModal(false);
    if (isSelf) {
      navigateToProfile(authUser, { rootStack: true });
      return;
    }
    const targetObj = validHandle ? { handle: validHandle, _id: validUserId } : { _id: validUserId };
    navigateToProfile(targetObj, { rootStack: true });
  };

  // Organizer Resolution
  const organizer = event?.organizer || event?.host || event?.creator;
  let rawOrgHandle: string | undefined;
  const candidateOrgHandle = organizer?.handle || organizer?.user?.handle;
  if (typeof candidateOrgHandle === 'string') {
    const trimmed = candidateOrgHandle.trim().replace(/^@+/, '');
    if (trimmed.length > 0 && /^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
      rawOrgHandle = trimmed;
    }
  }

  let rawOrgId: string | undefined;
  const candidateOrgId = organizer?.user?._id || organizer?.userId || organizer?._id || organizer?.id;
  if (typeof candidateOrgId === 'string') {
    const trimmed = candidateOrgId.trim();
    if (/^[a-fA-F0-9]{24}$/.test(trimmed)) {
      rawOrgId = trimmed;
    }
  }

  const isOrganizerSelf = Boolean(
    organizer && authUser && (
      (rawOrgId && rawOrgId === authUser._id) ||
      (rawOrgHandle && authUser.handle && rawOrgHandle.toLowerCase() === authUser.handle.toLowerCase())
    )
  );

  const rawOrgCandidate = isOrganizerSelf
    ? (authUser || { handle: authUser?.handle, _id: authUser?._id })
    : (rawOrgHandle ? { handle: rawOrgHandle, _id: rawOrgId } : (rawOrgId ? { _id: rawOrgId } : null));
  const organizerTarget = rawOrgCandidate ? resolveTarget(rawOrgCandidate) : null;
  const organizerName = isOrganizerSelf
    ? `${authUser?.name || 'You'} (You)`
    : (organizer?.displayName || organizer?.name || (rawOrgHandle ? `@${rawOrgHandle}` : 'Event Organizer'));
  const organizerAvatar = isOrganizerSelf ? authUser?.avatar : (organizer?.avatar || organizer?.avatarUrl || organizer?.user?.avatar);

  const handleNavigateToOrganizer = () => {
    if (!organizerTarget) return;
    if (isOrganizerSelf) {
      navigateToProfile(authUser, { rootStack: true });
      return;
    }
    const targetObj = rawOrgHandle ? { handle: rawOrgHandle, _id: rawOrgId } : { _id: rawOrgId };
    navigateToProfile(targetObj, { rootStack: true });
  };

  if (loading) return <SafeAreaView style={s.centered}><ActivityIndicator color="#f59e0b" /></SafeAreaView>;
  if (!event) return <SafeAreaView style={s.centered}><Text style={{ color: '#fff' }}>Not found</Text></SafeAreaView>;

  const attendeesCount = attendees.length > 0 ? attendees.length : (event.attendees?.length || 0);

  return (
    <SafeAreaView style={s.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Hero Image */}
        <View style={s.heroWrap}>
          <Image
            source={{ uri: event.imageUrl || 'https://images.unsplash.com/photo-1540575467063-178a50c2df87' }}
            style={s.hero}
          />
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back">
            <MaterialIcons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={s.content}>
          <Text style={s.title}>{event.title}</Text>
          <Text style={s.date}>
            <MaterialIcons name="event" size={16} color="#f59e0b" />{' '}
            {event.date || event.startDate ? new Date(event.date || event.startDate).toLocaleString() : 'Date TBA'}
          </Text>

          {/* Location / Venue */}
          {(event.venue || event.address || event.location?.name) && (
            <Text style={s.venue}>
              <MaterialIcons name="location-on" size={16} color="#38bdf8" />{' '}
              {event.venue || event.location?.name || event.address}
            </Text>
          )}

          {/* Organizer Identity Card */}
          <View style={s.sectionDivider} />
          <Text style={s.sectionTitle}>Organized by</Text>
          {organizerTarget ? (
            <TouchableOpacity
              style={s.organizerCard}
              onPress={handleNavigateToOrganizer}
              accessibilityRole="button"
              accessibilityLabel={`View ${organizerName}'s profile`}
              activeOpacity={0.7}
            >
              {organizerAvatar ? (
                <Image source={{ uri: organizerAvatar }} style={s.organizerAvatar} />
              ) : (
                <View style={s.organizerAvatarFallback}>
                  <Text style={s.organizerAvatarText}>{(organizerName || 'O')[0].toUpperCase()}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={s.organizerName} numberOfLines={1}>{organizerName}</Text>
                <Text style={s.organizerRole}>Verified Host · View Profile →</Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color="#94a3b8" />
            </TouchableOpacity>
          ) : (
            <View style={s.organizerCard}>
              <View style={s.organizerAvatarFallback}>
                <Text style={s.organizerAvatarText}>{(organizerName || 'O')[0].toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.organizerName} numberOfLines={1}>{organizerName}</Text>
                <Text style={s.organizerRole}>Event Organizer</Text>
              </View>
            </View>
          )}

          {/* Attendees Section Card / Trigger */}
          <View style={s.sectionDivider} />
          <View style={s.attendeeHeaderRow}>
            <Text style={s.sectionTitle}>Attendees ({attendeesCount})</Text>
            <TouchableOpacity
              style={s.viewAttendeesBtn}
              onPress={handleOpenAttendees}
              accessibilityRole="button"
              accessibilityLabel="View all attendees"
              activeOpacity={0.7}
            >
              <Text style={s.viewAttendeesText}>View All</Text>
              <MaterialIcons name="chevron-right" size={18} color="#38bdf8" />
            </TouchableOpacity>
          </View>

          {/* Attendees Preview Row */}
          <TouchableOpacity
            style={s.attendeePreviewCard}
            onPress={handleOpenAttendees}
            activeOpacity={0.7}
          >
            <View style={s.avatarStack}>
              {attendees.slice(0, 4).map((att, idx) => {
                const { isAnon, avatar, name } = resolveAttendeeIdentity(att);
                return (
                  <View key={idx} style={[s.stackAvatar, { zIndex: 10 - idx, marginLeft: idx === 0 ? 0 : -10 }]}>
                    {avatar && !isAnon ? (
                      <Image source={{ uri: avatar }} style={{ width: 32, height: 32, borderRadius: 16 }} />
                    ) : (
                      <View style={[s.stackFallback, isAnon && { backgroundColor: '#475569' }]}>
                        {isAnon ? (
                          <MaterialIcons name="visibility-off" size={14} color="#94a3b8" />
                        ) : (
                          <Text style={{ color: '#fff', fontSize: 12, fontWeight: 'bold' }}>{(name || 'A')[0].toUpperCase()}</Text>
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
            <Text style={s.attendeeCountText}>
              {attendeesCount > 0 ? `${attendeesCount} people attending` : 'Be the first to RSVP!'}
            </Text>
          </TouchableOpacity>

          {/* Description */}
          <View style={s.sectionDivider} />
          <Text style={s.sectionTitle}>About this Event</Text>
          <Text style={s.desc}>{event.description || 'No description provided.'}</Text>

          {/* RSVP Button */}
          <TouchableOpacity style={s.rsvpBtn} onPress={handleRSVP} activeOpacity={0.8}>
            <Text style={s.rsvpText}>RSVP Now</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Attendees Modal */}
      <ModalWrapper
        visible={showAttendeesModal}
        title={`Attendees (${attendeesCount})`}
        onClose={() => setShowAttendeesModal(false)}
        maxModalHeight="75%"
      >
        {loadingAttendees ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator color="#38bdf8" />
          </View>
        ) : attendees.length === 0 ? (
          <View style={{ paddingVertical: 30, alignItems: 'center' }}>
            <Feather name="users" size={40} color="#64748b" style={{ marginBottom: 12 }} />
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>No attendees yet</Text>
          </View>
        ) : (
          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={true}>
            {attendees.map((att, index) => {
              const { isAnon, isSelf, target, name, handle, avatar } = resolveAttendeeIdentity(att);
              const isClickable = !isAnon && !!target;

              return (
                <View
                  key={index}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 12,
                    borderBottomWidth: 1,
                    borderBottomColor: 'rgba(255,255,255,0.06)'
                  }}
                >
                  {isClickable ? (
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
                      onPress={() => handleNavigateToAttendee(att)}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${name}'s profile`}
                      activeOpacity={0.7}
                    >
                      {avatar ? (
                        <Image source={{ uri: avatar }} style={{ width: 40, height: 40, borderRadius: 20, marginRight: 12 }} />
                      ) : (
                        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                          <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(name || 'A')[0].toUpperCase()}</Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>
                          {name}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                          {handle ? `@${handle.replace(/^@+/, '')}` : (isSelf ? 'You' : (att.status || 'Going'))}
                        </Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
                    </TouchableOpacity>
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: isAnon ? '#334155' : '#475569', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
                        {isAnon ? (
                          <MaterialIcons name="visibility-off" size={20} color="#94a3b8" />
                        ) : (
                          <Text style={{ color: '#fff', fontWeight: 'bold' }}>{(name || 'A')[0].toUpperCase()}</Text>
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: isAnon ? colors.textMuted : colors.textPrimary, fontSize: 15, fontWeight: '600', fontStyle: isAnon ? 'italic' : 'normal' }} numberOfLines={1}>
                          {name}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                          {isAnon ? 'Private attendee' : (att.status || 'Going')}
                        </Text>
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}
      </ModalWrapper>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090d16' },
  centered: { flex: 1, backgroundColor: '#090d16', justifyContent: 'center', alignItems: 'center' },
  heroWrap: { position: 'relative', width: '100%', height: 240 },
  hero: { width: '100%', height: '100%' },
  backBtn: { position: 'absolute', top: 50, left: 20, backgroundColor: 'rgba(0,0,0,0.6)', padding: 10, borderRadius: 24, zIndex: 10 },
  content: { padding: 20, gap: 10 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  date: { fontSize: 15, color: '#f59e0b', fontWeight: '500' },
  venue: { fontSize: 14, color: '#38bdf8', fontWeight: '500' },
  sectionDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 },
  organizerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 12,
  },
  organizerAvatar: { width: 44, height: 44, borderRadius: 22 },
  organizerAvatarFallback: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#0284c7', justifyContent: 'center', alignItems: 'center' },
  organizerAvatarText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  organizerName: { color: '#fff', fontSize: 16, fontWeight: '600' },
  organizerRole: { color: '#38bdf8', fontSize: 12, marginTop: 2 },
  attendeeHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  viewAttendeesBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  viewAttendeesText: { color: '#38bdf8', fontSize: 13, fontWeight: '600' },
  attendeePreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 12,
  },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  stackAvatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: '#090d16', overflow: 'hidden' },
  stackFallback: { width: '100%', height: '100%', backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' },
  attendeeCountText: { color: '#cbd5e1', fontSize: 14, fontWeight: '500', flex: 1 },
  desc: { fontSize: 14, color: '#cbd5e1', lineHeight: 22 },
  rsvpBtn: { backgroundColor: '#3b82f6', padding: 16, borderRadius: 14, alignItems: 'center', marginTop: 14 },
  rsvpText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
});


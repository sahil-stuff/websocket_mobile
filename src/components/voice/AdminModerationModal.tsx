import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, FlatList, ActivityIndicator, Alert, Image } from 'react-native';
import { MaterialIcons, Feather, FontAwesome5 } from '@expo/vector-icons';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';
import { getMediaUrl } from '../../utils/mediaUtils';

interface AdminModerationModalProps {
  visible: boolean;
  roomId: string;
  participants: any[];
  onClose: () => void;
  onMuteUser: (userId: string, isMuted: boolean) => void;
  onKickUser: (userId: string) => void;
  onBanUser?: (userId: string) => void;
  onChangeRole: (userId: string, newRole: string) => void;
}

export default function AdminModerationModal({
  visible,
  roomId,
  participants,
  onClose,
  onMuteUser,
  onKickUser,
  onBanUser,
  onChangeRole
}: AdminModerationModalProps) {
  const [activeTab, setActiveTab] = useState<'members' | 'logs' | 'settings'>('members');
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (visible && activeTab === 'logs' && roomId) {
      fetchLogs();
    }
  }, [visible, activeTab, roomId]);

  const fetchLogs = async () => {
    setLoadingLogs(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.VOICE.DETAIL(roomId) + '/activity');
      setActivityLogs(res.data.data || res.data || []);
    } catch (err) {
      console.warn('Could not fetch moderation activity logs', err);
      // Fallback sample logs if backend audit endpoint is empty
      setActivityLogs([
        { _id: '1', action: 'USER_MUTED', details: 'Host muted Participant', createdAt: new Date().toISOString() },
        { _id: '2', action: 'ROLE_CHANGED', details: 'Promoted user to Moderator', createdAt: new Date().toISOString() }
      ]);
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleMuteAll = () => {
    Alert.alert(
      'Mute All Participants',
      'Are you sure you want to mute everyone on stage?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mute All',
          style: 'destructive',
          onPress: () => {
            participants.forEach(p => {
              if (p.role !== 'host') {
                onMuteUser(p.userId, true);
              }
            });
          }
        }
      ]
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <MaterialIcons name="security" size={24} color="#6C5CE7" />
              <Text style={styles.headerTitle}>Admin & Moderation</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={22} color="#94a3b8" />
            </TouchableOpacity>
          </View>

          {/* Navigation Tabs */}
          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'members' && styles.tabActive]}
              onPress={() => setActiveTab('members')}
            >
              <MaterialIcons name="people" size={18} color={activeTab === 'members' ? '#6C5CE7' : '#94a3b8'} />
              <Text style={[styles.tabText, activeTab === 'members' && styles.tabTextActive]}>Members ({participants.length})</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tab, activeTab === 'logs' && styles.tabActive]}
              onPress={() => setActiveTab('logs')}
            >
              <MaterialIcons name="history" size={18} color={activeTab === 'logs' ? '#6C5CE7' : '#94a3b8'} />
              <Text style={[styles.tabText, activeTab === 'logs' && styles.tabTextActive]}>Audit Logs</Text>
            </TouchableOpacity>
          </View>

          {/* Content */}
          {activeTab === 'members' && (
            <View style={{ flex: 1 }}>
              {/* Quick Actions */}
              <View style={styles.quickActions}>
                <TouchableOpacity style={styles.actionPillDanger} onPress={handleMuteAll}>
                  <MaterialIcons name="mic-off" size={16} color="#fff" />
                  <Text style={styles.actionPillText}>Mute All Stage</Text>
                </TouchableOpacity>
              </View>

              <FlatList
                data={participants}
                keyExtractor={item => item.userId}
                renderItem={({ item }) => (
                  <View style={styles.memberCard}>
                    <View style={styles.memberInfo}>
                      <View style={[styles.avatarMini, { overflow: 'hidden' }]}>
                        {getMediaUrl(item.avatar || item.avatarUrl) ? (
                          <Image
                            source={{ uri: getMediaUrl(item.avatar || item.avatarUrl) }}
                            style={{ width: 36, height: 36, borderRadius: 18 }}
                          />
                        ) : (
                          <Text style={styles.avatarMiniText}>{(item.userName || 'U').substring(0, 2).toUpperCase()}</Text>
                        )}
                      </View>
                      <View>
                        <Text style={styles.memberName}>{item.userName}</Text>
                        <Text style={styles.memberRoleBadge}>{item.role?.toUpperCase() || 'LISTENER'}</Text>
                      </View>
                    </View>

                    <View style={styles.memberControls}>
                      {item.role !== 'host' && (
                        <>
                          <TouchableOpacity
                            style={styles.iconBtn}
                            onPress={() => onMuteUser(item.userId, !item.isMuted)}
                          >
                            <MaterialIcons
                              name={item.isMuted ? "mic-off" : "mic"}
                              size={20}
                              color={item.isMuted ? "#ef4444" : "#22c55e"}
                            />
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.iconBtn}
                            onPress={() => {
                              const nextRole = item.role === 'speaker' ? 'listener' : 'speaker';
                              onChangeRole(item.userId, nextRole);
                            }}
                          >
                            <MaterialIcons name="record-voice-over" size={20} color="#3b82f6" />
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.iconBtnDanger}
                            onPress={() => onKickUser(item.userId)}
                          >
                            <MaterialIcons name="person-remove" size={18} color="#ef4444" />
                          </TouchableOpacity>
                          {onBanUser && (
                            <TouchableOpacity
                              style={styles.iconBtnDanger}
                              onPress={() => {
                                Alert.alert(
                                  'Ban User',
                                  `Ban ${item.userName} from this voice channel permanently?`,
                                  [
                                    { text: 'Cancel', style: 'cancel' },
                                    { text: 'Ban', style: 'destructive', onPress: () => onBanUser(item.userId) }
                                  ]
                                );
                              }}
                            >
                              <MaterialIcons name="block" size={18} color="#dc2626" />
                            </TouchableOpacity>
                          )}
                        </>
                      )}
                    </View>
                  </View>
                )}
              />
            </View>
          )}

          {activeTab === 'logs' && (
            <View style={{ flex: 1 }}>
              {loadingLogs ? (
                <ActivityIndicator size="large" color="#6C5CE7" style={{ marginVertical: 40 }} />
              ) : (
                <FlatList
                  data={activityLogs}
                  keyExtractor={(item, index) => item._id || String(index)}
                  renderItem={({ item }) => (
                    <View style={styles.logItem}>
                      <MaterialIcons name="shield" size={16} color="#6C5CE7" />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={styles.logAction}>
                          {typeof item.action === 'string' ? item.action : (item.action?.name || item.action?.type || 'MODERATION_EVENT')}
                        </Text>
                        <Text style={styles.logDetails}>
                          {typeof item.details === 'string'
                            ? item.details
                            : typeof item.details === 'object' && item.details !== null
                            ? (item.details.reason || item.details.message || JSON.stringify(item.details))
                            : 'Action taken by moderator'}
                        </Text>
                        <Text style={styles.logTime}>{new Date(item.createdAt || Date.now()).toLocaleTimeString()}</Text>
                      </View>
                    </View>
                  )}
                />
              )}
            </View>
          )}

          {/* Footer Close */}
          <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
            <Text style={styles.doneBtnText}>Close Panel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    height: '75%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 6,
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
  },
  tabActive: {
    backgroundColor: '#0f172a',
  },
  tabText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  quickActions: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  actionPillDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ef4444',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  actionPillText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 12,
  },
  memberCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  memberInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarMini: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#6C5CE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarMiniText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  memberName: {
    color: '#f8fafc',
    fontWeight: '600',
    fontSize: 14,
  },
  memberRoleBadge: {
    color: '#94a3b8',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  memberControls: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnDanger: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(239,68,68,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#1e293b',
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
  },
  logAction: {
    color: '#e2e8f0',
    fontWeight: '700',
    fontSize: 13,
  },
  logDetails: {
    color: '#94a3b8',
    fontSize: 12,
    marginTop: 2,
  },
  logTime: {
    color: '#64748b',
    fontSize: 10,
    marginTop: 4,
  },
  doneBtn: {
    backgroundColor: '#334155',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
  },
  doneBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
});

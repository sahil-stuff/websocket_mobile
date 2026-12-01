import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Animated } from 'react-native';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { CallRole } from '../../hooks/useCallManager';

interface PreJoinModalProps {
  visible: boolean;
  roomName: string;
  initialRole?: CallRole;
  onJoin: (role: CallRole, isMuted: boolean, isSpeakerOn: boolean) => void;
  onCancel: () => void;
}

export default function PreJoinModal({
  visible,
  roomName,
  initialRole,
  onJoin,
  onCancel
}: PreJoinModalProps) {
  const [selectedRole, setSelectedRole] = useState<CallRole>(initialRole || 'speaker');

  useEffect(() => {
    if (initialRole) {
      setSelectedRole(initialRole);
    }
  }, [initialRole]);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [micLevel, setMicLevel] = useState(0);

  // Meter animation bar
  const meterAnim = useState(new Animated.Value(0.1))[0];

  useEffect(() => {
    let recording: Audio.Recording | null = null;
    let interval: NodeJS.Timeout | null = null;

    if (visible && !isMuted) {
      const startMicMonitoring = async () => {
        try {
          await Audio.requestPermissionsAsync();
          await Audio.setAudioModeAsync({
            allowsRecordingIOS: true,
            playsInSilentModeIOS: true,
          });

          const { recording: rec } = await Audio.Recording.createAsync(
            Audio.RecordingOptionsPresets.LOW_QUALITY
          );
          recording = rec;

          interval = setInterval(async () => {
            if (recording) {
              const status = await recording.getStatusAsync();
              if (status.isRecording && status.metering !== undefined) {
                // metering ranges from -160 to 0
                const db = status.metering || -160;
                const normalized = Math.min(Math.max((db + 160) / 160, 0.05), 1.0);
                setMicLevel(normalized);

                Animated.timing(meterAnim, {
                  toValue: normalized,
                  duration: 100,
                  useNativeDriver: false,
                }).start();
              }
            }
          }, 150);
        } catch (err) {
          console.warn('Mic monitoring error:', err);
        }
      };

      startMicMonitoring();
    } else {
      setMicLevel(0);
      meterAnim.setValue(0.05);
    }

    return () => {
      if (interval) clearInterval(interval);
      if (recording) {
        recording.stopAndUnloadAsync().catch(() => {});
      }
    };
  }, [visible, isMuted]);

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.badgeText}>PRE-JOIN CHECK</Text>
          <Text style={styles.title} numberOfLines={1}>{roomName}</Text>
          <Text style={styles.subtitle}>Configure audio settings before entering stage</Text>

          {/* Mic Meter Display */}
          <View style={styles.meterBox}>
            <View style={styles.meterHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <MaterialIcons
                  name={isMuted ? "mic-off" : "mic"}
                  size={20}
                  color={isMuted ? "#ef4444" : "#22c55e"}
                />
                <Text style={styles.meterLabel}>
                  {isMuted ? "Microphone Muted" : "Microphone Active"}
                </Text>
              </View>
              <Text style={styles.dbText}>
                {isMuted ? "OFF" : `${Math.round(micLevel * 100)}%`}
              </Text>
            </View>

            <View style={styles.meterTrack}>
              <Animated.View
                style={[
                  styles.meterFill,
                  {
                    width: meterAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', '100%']
                    }),
                    backgroundColor: isMuted ? '#ef4444' : '#22c55e'
                  }
                ]}
              />
            </View>
          </View>

          {/* Toggles */}
          <View style={styles.togglesRow}>
            <TouchableOpacity
              style={[styles.toggleBtn, isMuted && styles.toggleBtnActiveErr]}
              onPress={() => setIsMuted(!isMuted)}
            >
              <MaterialIcons
                name={isMuted ? "mic-off" : "mic"}
                size={24}
                color={isMuted ? "#fff" : "#94a3b8"}
              />
              <Text style={[styles.toggleText, isMuted && { color: '#fff' }]}>
                {isMuted ? "Muted" : "Mic On"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.toggleBtn, isSpeakerOn && styles.toggleBtnActive]}
              onPress={() => setIsSpeakerOn(!isSpeakerOn)}
            >
              <Feather
                name={isSpeakerOn ? "volume-2" : "volume-x"}
                size={24}
                color={isSpeakerOn ? "#fff" : "#94a3b8"}
              />
              <Text style={[styles.toggleText, isSpeakerOn && { color: '#fff' }]}>
                {isSpeakerOn ? "Speaker" : "Earpiece"}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Role Choice */}
          <Text style={styles.sectionHeader}>Join As</Text>
          <View style={styles.rolesRow}>
            {initialRole === 'host' && (
              <TouchableOpacity
                style={[styles.roleChip, selectedRole === 'host' && styles.roleChipActive, { borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.15)' }]}
                onPress={() => setSelectedRole('host')}
              >
                <MaterialIcons
                  name="stars"
                  size={18}
                  color="#f59e0b"
                />
                <Text style={[styles.roleChipText, { color: '#f59e0b', fontWeight: 'bold' }]}>
                  👑 Host (Owner)
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.roleChip, selectedRole === 'speaker' && styles.roleChipActive]}
              onPress={() => setSelectedRole('speaker')}
            >
              <MaterialIcons
                name="record-voice-over"
                size={18}
                color={selectedRole === 'speaker' ? '#6C5CE7' : '#94a3b8'}
              />
              <Text style={[styles.roleChipText, selectedRole === 'speaker' && styles.roleChipTextActive]}>
                Speaker (Stage)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.roleChip, selectedRole === 'listener' && styles.roleChipActive]}
              onPress={() => setSelectedRole('listener')}
            >
              <MaterialIcons
                name="headset"
                size={18}
                color={selectedRole === 'listener' ? '#6C5CE7' : '#94a3b8'}
              />
              <Text style={[styles.roleChipText, selectedRole === 'listener' && styles.roleChipTextActive]}>
                Listener
              </Text>
            </TouchableOpacity>
          </View>

          {/* Actions */}
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.joinBtn}
              onPress={() => onJoin(selectedRole, isMuted, isSpeakerOn)}
            >
              <Text style={styles.joinBtnText}>Join Room Now</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: '#1e293b',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  badgeText: {
    color: '#6C5CE7',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  title: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 2,
    marginBottom: 20,
  },
  meterBox: {
    backgroundColor: '#0f172a',
    borderRadius: 14,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  meterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  meterLabel: {
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  dbText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '700',
  },
  meterTrack: {
    height: 8,
    backgroundColor: '#1e293b',
    borderRadius: 4,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: 4,
  },
  togglesRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    backgroundColor: '#0f172a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  toggleBtnActive: {
    backgroundColor: '#3b82f6',
    borderColor: '#3b82f6',
  },
  toggleBtnActiveErr: {
    backgroundColor: '#ef4444',
    borderColor: '#ef4444',
  },
  toggleText: {
    color: '#94a3b8',
    fontWeight: '600',
    fontSize: 14,
  },
  sectionHeader: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
  },
  rolesRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 24,
  },
  roleChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    backgroundColor: '#0f172a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  roleChipActive: {
    borderColor: '#6C5CE7',
    backgroundColor: 'rgba(108,92,231,0.15)',
  },
  roleChipText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
  },
  roleChipTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelBtn: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: '#334155',
  },
  cancelBtnText: {
    color: '#cbd5e1',
    fontWeight: '600',
  },
  joinBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 14,
    backgroundColor: '#6C5CE7',
    alignItems: 'center',
  },
  joinBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
});

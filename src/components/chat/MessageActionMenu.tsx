import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';

interface MessageActionMenuProps {
  visible: boolean;
  onClose: () => void;
  onAction: (action: string) => void;
  isMyMessage: boolean;
  isStarred?: boolean;
}

export default function MessageActionMenu({ visible, onClose, onAction, isMyMessage, isStarred = false }: MessageActionMenuProps) {
  const reactions = ['❤️', '👍', '😂', '😮', '😢', '🙏'];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={styles.menu}>
              {/* Quick Reactions */}
              <View style={styles.reactionsRow}>
                <Text style={styles.reactionsTitle}>Quick Reactions</Text>
                <View style={styles.reactionsList}>
                  {reactions.map((emoji, index) => (
                    <TouchableOpacity key={index} style={styles.reactionBtn} onPress={() => onAction(`react:${emoji}`)}>
                      <Text style={styles.reactionEmoji}>{emoji}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Menu Items */}
              <View style={styles.menuItemsList}>
                <TouchableOpacity style={styles.menuItem} onPress={() => onAction('reply')}>
                  <MaterialIcons name="reply" size={20} color="#e2e8f0" style={styles.menuIconScale} />
                  <Text style={styles.menuText}>Reply</Text>
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.menuItem} onPress={() => onAction('copy')}>
                  <MaterialIcons name="content-copy" size={20} color="#e2e8f0" style={styles.menuIconScale} />
                  <Text style={styles.menuText}>Copy</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={() => onAction('forward')}>
                  <MaterialIcons name="arrow-forward" size={20} color="#e2e8f0" style={styles.menuIconScale} />
                  <Text style={styles.menuText}>Forward</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={() => onAction('star')}>
                  <MaterialIcons name={isStarred ? 'star' : 'star-outline'} size={20} color="#eab308" style={styles.menuIconScale} />
                  <Text style={styles.menuText}>{isStarred ? 'Unstar Message' : 'Star Message'}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={() => onAction('delete_me')}>
                  <MaterialIcons name="delete-outline" size={20} color="#e2e8f0" style={styles.menuIconScale} />
                  <Text style={styles.menuText}>Delete for me</Text>
                </TouchableOpacity>

                {isMyMessage && (
                  <TouchableOpacity style={styles.menuItem} onPress={() => onAction('delete_everyone')}>
                    <MaterialIcons name="delete-forever" size={20} color="#ef4444" style={styles.menuIconScale} />
                    <Text style={[styles.menuText, { color: '#ef4444' }]}>Delete for everyone</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity style={styles.menuItem} onPress={() => onAction('clear_chat')}>
                  <MaterialIcons name="cleaning-services" size={20} color="#f97316" style={styles.menuIconScale} />
                  <Text style={[styles.menuText, { color: '#f97316' }]}>Clear Chat</Text>
                </TouchableOpacity>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menu: {
    width: 280,
    backgroundColor: 'rgba(15, 21, 36, 0.95)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  reactionsRow: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.02)',
  },
  reactionsTitle: {
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  reactionsList: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reactionBtn: {
    padding: 4,
  },
  reactionEmoji: {
    fontSize: 24,
  },
  menuItemsList: {
    paddingVertical: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    gap: 16,
  },
  menuIconScale: {
    transform: [{ scaleX: -1 }],
  },
  menuText: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '500',
  }
});

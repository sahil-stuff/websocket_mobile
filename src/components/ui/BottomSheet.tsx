import React from 'react';
import { View, Text, Modal, TouchableOpacity } from 'react-native';
import { colors, radius } from '../../theme/tokens';

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

export function BottomSheet({ visible, onClose, title, children }: BottomSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity
        activeOpacity={1}
        onPress={onClose}
        style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)', justifyContent: 'flex-end' }}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={{
            backgroundColor: colors.bg.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.bg.glassBorder,
            padding: 20,
            maxHeight: '80%',
          }}
        >
          {title && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
              <Text style={{ color: colors.text.primary, fontSize: 18, fontWeight: 'bold' }}>{title}</Text>
              <TouchableOpacity onPress={onClose}>
                <Text style={{ color: colors.text.secondary, fontSize: 16 }}>✕</Text>
              </TouchableOpacity>
            </View>
          )}
          {children}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

import React from 'react';
import {
  View, Text, StyleSheet, Modal, TouchableOpacity,
  KeyboardAvoidingView, Platform, ViewStyle
} from 'react-native';
import { BlurView } from 'expo-blur';
import { MaterialIcons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';

export interface ModalWrapperProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  position?: 'center' | 'bottom';
  showCloseButton?: boolean;
  maxModalHeight?: string;
  style?: ViewStyle;
}

export const ModalWrapper: React.FC<ModalWrapperProps> = ({
  visible,
  onClose,
  title,
  subtitle,
  children,
  position = 'center',
  showCloseButton = true,
  maxModalHeight,
  style,
}) => {
  const { isDark, colors } = useTheme();

  if (!visible) return null;

  const isBottom = position === 'bottom';

  return (
    <Modal
      visible={visible}
      animationType={isBottom ? 'slide' : 'fade'}
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.container,
          isBottom ? styles.positionBottom : styles.positionCenter,
        ]}
      >
        {/* Backdrop Touch Dismiss */}
        <TouchableOpacity
          style={styles.backdropTouch}
          activeOpacity={1}
          onPress={onClose}
        >
          <BlurView
            intensity={30}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={[styles.backdropFill, { backgroundColor: colors.modalOverlay }]} />
        </TouchableOpacity>

        {/* Modal Card */}
        <View
          style={[
            styles.card,
            isBottom ? styles.cardBottom : styles.cardCenter,
            {
              backgroundColor: colors.modalBg,
              borderColor: colors.cardBorder,
            },
            maxModalHeight ? { maxHeight: maxModalHeight as any } : undefined,
            style,
          ]}
        >
          {isBottom && <View style={[styles.handlePill, { backgroundColor: colors.cardBorder }]} />}

          {(title || showCloseButton) && (
            <View style={[styles.headerRow, { borderBottomColor: colors.headerBorder }]}>
              <View style={styles.titleWrap}>
                {title ? <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text> : null}
                {subtitle ? <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text> : null}
              </View>

              {showCloseButton && (
                <TouchableOpacity
                  onPress={onClose}
                  style={[styles.closeBtn, { backgroundColor: colors.iconBg }]}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  activeOpacity={0.7}
                >
                  <MaterialIcons name="close" size={20} color={colors.iconColor} />
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={styles.contentWrap}>{children}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  positionCenter: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  positionBottom: {
    justifyContent: 'flex-end',
  },
  backdropTouch: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropFill: {
    ...StyleSheet.absoluteFillObject,
  },
  card: {
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
  },
  cardCenter: {
    width: '92%',
    maxWidth: 440,
    borderRadius: 24,
    padding: 20,
  },
  cardBottom: {
    width: '100%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomWidth: 0,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  handlePill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
  },
  titleWrap: {
    flex: 1,
    paddingRight: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentWrap: {
    width: '100%',
  },
});

export default ModalWrapper;

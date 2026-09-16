import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, TextInput, ActivityIndicator } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming } from 'react-native-reanimated';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useTheme } from '../../hooks/useTheme';

export type AlertType = 'success' | 'error' | 'info' | 'warning';

export interface CustomAlertProps {
  visible: boolean;
  title: string;
  message?: string;
  type?: AlertType;
  confirmText?: string;
  cancelText?: string;
  showCancel?: boolean;
  isDestructive?: boolean;
  isPrompt?: boolean;
  promptPlaceholder?: string;
  defaultValue?: string;
  loading?: boolean;
  onConfirm?: (value?: string) => void;
  onClose: () => void;
}

export default function CustomAlert({
  visible,
  title,
  message,
  type = 'info',
  confirmText = 'OK',
  cancelText = 'Cancel',
  showCancel = false,
  isDestructive = false,
  isPrompt = false,
  promptPlaceholder = 'Enter text...',
  defaultValue = '',
  loading = false,
  onConfirm,
  onClose,
}: CustomAlertProps) {
  const { isDark, colors } = useTheme();
  const scale = useSharedValue(0.85);
  const opacity = useSharedValue(0);
  const [inputValue, setInputValue] = useState(defaultValue);

  useEffect(() => {
    if (visible) {
      setInputValue(defaultValue);
      scale.value = withSpring(1, { damping: 16, stiffness: 200 });
      opacity.value = withTiming(1, { duration: 180 });
    } else {
      scale.value = withTiming(0.85, { duration: 180 });
      opacity.value = withTiming(0, { duration: 180 });
    }
  }, [visible, defaultValue]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <Ionicons name="checkmark-circle" size={44} color="#10b981" />;
      case 'error':
        return <Ionicons name="alert-circle" size={44} color="#ef4444" />;
      case 'warning':
        return <Ionicons name="warning" size={44} color="#f59e0b" />;
      case 'info':
      default:
        return <Ionicons name="information-circle" size={44} color="#3b82f6" />;
    }
  };

  const getConfirmBgColor = () => {
    if (isDestructive) return '#ef4444';
    switch (type) {
      case 'success': return '#10b981';
      case 'warning': return '#f59e0b';
      case 'error': return '#ef4444';
      default: return '#3b82f6';
    }
  };

  const handleConfirmPress = () => {
    if (onConfirm) {
      onConfirm(isPrompt ? inputValue : undefined);
    } else {
      onClose();
    }
  };

  if (!visible && opacity.value === 0) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <BlurView intensity={25} tint={isDark ? 'dark' : 'light'} style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        >
          <View style={[styles.backdropFill, { backgroundColor: colors.modalOverlay }]} />
        </TouchableOpacity>

        <Animated.View
          style={[
            styles.alertContainer,
            {
              backgroundColor: colors.modalBg,
              borderColor: colors.cardBorder,
            },
            animatedStyle,
          ]}
        >
          <View style={styles.iconContainer}>{getIcon()}</View>

          <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>

          {message ? (
            <Text style={[styles.message, { color: colors.textSecondary }]}>{message}</Text>
          ) : null}

          {isPrompt && (
            <TextInput
              style={[
                styles.promptInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.inputBorder,
                  color: colors.textPrimary,
                },
              ]}
              placeholder={promptPlaceholder}
              placeholderTextColor={colors.textMuted}
              value={inputValue}
              onChangeText={setInputValue}
              autoFocus
            />
          )}

          <View style={styles.buttonRow}>
            {showCancel && (
              <TouchableOpacity
                style={[styles.button, styles.cancelButton, { backgroundColor: colors.iconBg, borderColor: colors.cardBorder }]}
                onPress={onClose}
                activeOpacity={0.7}
                disabled={loading}
              >
                <Text style={[styles.cancelButtonText, { color: colors.textSecondary }]}>
                  {cancelText}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.button, { backgroundColor: getConfirmBgColor(), flex: showCancel ? 1 : 0, minWidth: showCancel ? 0 : 140 }]}
              onPress={handleConfirmPress}
              activeOpacity={0.8}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.confirmButtonText}>{confirmText}</Text>
              )}
            </TouchableOpacity>
          </View>
        </Animated.View>
      </BlurView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  backdropFill: {
    ...StyleSheet.absoluteFillObject,
  },
  alertContainer: {
    width: '88%',
    maxWidth: 380,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 12,
  },
  iconContainer: {
    marginBottom: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  promptInput: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 20,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    width: '100%',
  },
  button: {
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  cancelButton: {
    flex: 1,
    borderWidth: 1,
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  confirmButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
});

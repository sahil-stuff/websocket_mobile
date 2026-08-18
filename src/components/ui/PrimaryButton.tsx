import React from 'react';
import { TouchableOpacity, Text, StyleSheet, TouchableOpacityProps } from 'react-native';
import { theme } from '../../theme/tokens';

export interface PrimaryButtonProps extends TouchableOpacityProps {
  label: string;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({ label, style, ...props }) => {
  return (
    <TouchableOpacity style={[styles.button, style]} activeOpacity={0.8} {...props}>
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    backgroundColor: theme.colors.accent.primary,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: theme.colors.text.primary,
    fontFamily: theme.typography.body.family,
    fontSize: theme.typography.body.size,
    lineHeight: theme.typography.body.lineHeight,
    fontWeight: '600',
  },
});

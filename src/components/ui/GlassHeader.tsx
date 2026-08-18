import React from 'react';
import { View, StyleSheet, ViewProps, Text } from 'react-native';
import { theme } from '../../theme/tokens';

export interface GlassHeaderProps extends ViewProps {
  title: string;
}

export const GlassHeader: React.FC<GlassHeaderProps> = ({ title, style, ...props }) => {
  return (
    <View style={[styles.container, style]} {...props}>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderBottomColor: theme.colors.bg.glassBorder,
    borderBottomWidth: theme.glass.borderWidth,
    paddingTop: theme.spacing.xl,
    paddingBottom: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: theme.colors.text.primary,
    fontFamily: theme.typography.h1.family,
    fontSize: theme.typography.h1.size,
    lineHeight: theme.typography.h1.lineHeight,
  },
});

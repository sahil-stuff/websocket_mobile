import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet, Dimensions } from 'react-native';

const { width } = Dimensions.get('window');

export const DatingSkeleton: React.FC = () => {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.8,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <View style={s.container}>
      <Animated.View style={[s.cardSkeleton, { opacity }]}>
        <View style={s.cardImagePlaceholder}>
          <View style={s.badgePlaceholder} />
          <View style={s.namePlaceholder} />
          <View style={s.bioPlaceholder} />
        </View>
      </Animated.View>

      <View style={s.actionRow}>
        <View style={s.actionBtnSmall} />
        <View style={s.actionBtnLarge} />
        <View style={s.actionBtnLarge} />
        <View style={s.actionBtnSmall} />
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 20,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardSkeleton: {
    width: width - 40,
    height: '75%',
    borderRadius: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginTop: 10,
    overflow: 'hidden',
  },
  cardImagePlaceholder: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    padding: 20,
    justifyContent: 'flex-end',
    gap: 12,
  },
  badgePlaceholder: {
    width: 120,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(236, 72, 153, 0.3)',
  },
  namePlaceholder: {
    width: 180,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  bioPlaceholder: {
    width: '80%',
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 20,
  },
  actionBtnSmall: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  actionBtnLarge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(236, 72, 153, 0.2)',
  },
});

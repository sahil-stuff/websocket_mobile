import React, { useState, useEffect } from 'react';
import { TextInput, StyleSheet, Dimensions } from 'react-native';
import { PanGestureHandler, PanGestureHandlerGestureEvent } from 'react-native-gesture-handler';
import Animated, { useAnimatedGestureHandler, useAnimatedStyle, useSharedValue, runOnJS } from 'react-native-reanimated';

const { width, height } = Dimensions.get('window');

interface DraggableTextProps {
  id: string;
  initialText: string;
  color: string;
  fontSize: number;
  onUpdate: (id: string, text: string, x: number, y: number) => void;
}

export default function DraggableText({ id, initialText, color, fontSize, onUpdate }: DraggableTextProps) {
  const [text, setText] = useState(initialText);
  const translateX = useSharedValue(width / 2 - 50);
  const translateY = useSharedValue(height / 2 - 50);

  const reportPosition = (x: number, y: number) => {
    onUpdate(id, text, x, y);
  };

  const gestureHandler = useAnimatedGestureHandler<PanGestureHandlerGestureEvent, { startX: number; startY: number }>({
    onStart: (_, ctx) => {
      ctx.startX = translateX.value;
      ctx.startY = translateY.value;
    },
    onActive: (event, ctx) => {
      translateX.value = ctx.startX + event.translationX;
      translateY.value = ctx.startY + event.translationY;
    },
    onEnd: () => {
      runOnJS(reportPosition)(translateX.value, translateY.value);
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
      ] as any,
    };
  });

  useEffect(() => {
    reportPosition(translateX.value, translateY.value);
  }, [text]);

  return (
    <PanGestureHandler onGestureEvent={gestureHandler}>
      <Animated.View style={[styles.container, animatedStyle]}>
        <TextInput
          style={[styles.input, { color, fontSize }]}
          value={text}
          onChangeText={setText}
          multiline
          autoFocus
          placeholder="Type..."
          placeholderTextColor="rgba(255,255,255,0.5)"
        />
      </Animated.View>
    </PanGestureHandler>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    padding: 10,
    zIndex: 100,
  },
  input: {
    fontWeight: 'bold',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: -1, height: 1 },
    textShadowRadius: 10,
    minWidth: 100,
  },
});

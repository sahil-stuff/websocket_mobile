import React, { useRef, useEffect } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  runOnJS,
} from 'react-native-reanimated';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const TRASH_THRESHOLD = SCREEN_HEIGHT * 0.78;

export interface InteractableElementProps {
  id: string;
  initialX: number;
  initialY: number;
  children: React.ReactNode;
  onDelete?: (id: string) => void;
  onUpdate?: (id: string, data: any) => void;
  onTap?: (id: string) => void;
  isDrawingMode?: boolean;
  isEditingText?: boolean;
}

export default function InteractableElement({
  id,
  initialX,
  initialY,
  children,
  onDelete,
  onUpdate,
  onTap,
  isDrawingMode = false,
  isEditingText = false,
}: InteractableElementProps) {
  const translateX = useSharedValue(initialX);
  const translateY = useSharedValue(initialY);
  const startX = useSharedValue(initialX);
  const startY = useSharedValue(initialY);
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const rotation = useSharedValue(0);
  const startRotation = useSharedValue(0);
  const opacity = useSharedValue(1);
  const isDragging = useSharedValue(0);

  // Keep latest callbacks in refs so worklets never capture stale closures
  const onDeleteRef = useRef(onDelete);
  const onUpdateRef = useRef(onUpdate);
  const onTapRef = useRef(onTap);
  useEffect(() => { onDeleteRef.current = onDelete; }, [onDelete]);
  useEffect(() => { onUpdateRef.current = onUpdate; }, [onUpdate]);
  useEffect(() => { onTapRef.current = onTap; }, [onTap]);

  useEffect(() => {
    if (isDragging.value === 0) {
      translateX.value = initialX;
      translateY.value = initialY;
    }
  }, [initialX, initialY]);

  function notifyDelete() {
    onDeleteRef.current?.(id);
  }

  function notifyUpdate(x: number, y: number, s: number, r: number) {
    onUpdateRef.current?.(id, { x, y, scale: s, rotation: r });
  }

  function notifyTap() {
    onTapRef.current?.(id);
  }

  const tapGesture = Gesture.Tap()
    .enabled(!isDrawingMode)
    .onEnd(() => {
      runOnJS(notifyTap)();
    });

  const panGesture = Gesture.Pan()
    .enabled(!isDrawingMode)
    .minDistance(2)
    .onStart(() => {
      startX.value = translateX.value;
      startY.value = translateY.value;
      isDragging.value = 1;
    })
    .onUpdate((e) => {
      translateX.value = startX.value + e.translationX;
      translateY.value = startY.value + e.translationY;
      opacity.value = translateY.value > TRASH_THRESHOLD ? 0.4 : 1;
    })
    .onEnd(() => {
      isDragging.value = 0;
      opacity.value = 1;
      if (translateY.value > TRASH_THRESHOLD) {
        runOnJS(notifyDelete)();
      } else {
        runOnJS(notifyUpdate)(
          translateX.value,
          translateY.value,
          scale.value,
          rotation.value,
        );
      }
    });

  const pinchGesture = Gesture.Pinch()
    .enabled(!isDrawingMode)
    .onStart(() => {
      startScale.value = scale.value;
    })
    .onUpdate((e) => {
      scale.value = Math.max(0.3, Math.min(startScale.value * e.scale, 5));
    })
    .onEnd(() => {
      runOnJS(notifyUpdate)(
        translateX.value,
        translateY.value,
        scale.value,
        rotation.value,
      );
    });

  const rotationGesture = Gesture.Rotation()
    .enabled(!isDrawingMode)
    .onStart(() => {
      startRotation.value = rotation.value;
    })
    .onUpdate((e) => {
      rotation.value = startRotation.value + e.rotation;
    })
    .onEnd(() => {
      runOnJS(notifyUpdate)(
        translateX.value,
        translateY.value,
        scale.value,
        rotation.value,
      );
    });

  const composed = Gesture.Simultaneous(
    tapGesture,
    Gesture.Simultaneous(
      panGesture,
      Gesture.Simultaneous(pinchGesture, rotationGesture),
    ),
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
      { rotateZ: `${rotation.value}rad` },
    ] as any,
    opacity: opacity.value,
  }));

  const dragBorderStyle = useAnimatedStyle(() => ({
    borderWidth: isDragging.value * 1.5,
    borderColor: 'rgba(255,255,255,0.8)',
    borderRadius: 8,
  }));

  return (
    <GestureDetector gesture={composed}>
      <Animated.View style={[styles.container, animatedStyle]}>
        <Animated.View
          style={[styles.inner, dragBorderStyle]}
          pointerEvents={isEditingText ? 'auto' : 'none'}
        >
          {children}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 100,
  },
  inner: {
    padding: 6,
  },
});


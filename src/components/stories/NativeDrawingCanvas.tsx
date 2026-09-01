import React, { useState, useCallback, useRef, useEffect } from 'react';
import { StyleSheet, View, Dimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue, runOnJS } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

const { width, height } = Dimensions.get('window');

interface DrawingPath {
  d: string;
  color: string;
  strokeWidth: number;
}

interface NativeDrawingCanvasProps {
  currentColor: string;
  isDrawingMode: boolean;
  onPathAdded: (path: DrawingPath) => void;
  paths: DrawingPath[];
}

export default function NativeDrawingCanvas({ currentColor, isDrawingMode, onPathAdded, paths }: NativeDrawingCanvasProps) {
  const [currentPath, setCurrentPath] = useState<DrawingPath | null>(null);

  // Keep latest props accessible from JS-thread callbacks without stale closures
  const colorRef = useRef(currentColor);
  const onPathAddedRef = useRef(onPathAdded);
  useEffect(() => { colorRef.current = currentColor; }, [currentColor]);
  useEffect(() => { onPathAddedRef.current = onPathAdded; }, [onPathAdded]);

  // Accumulate SVG path string inside the worklet; shared values are worklet-safe
  const pathD = useSharedValue('');

  const handleStart = useCallback((x: number, y: number) => {
    setCurrentPath({ d: `M ${x} ${y}`, color: colorRef.current, strokeWidth: 5 });
  }, []);

  const handleUpdate = useCallback((d: string) => {
    setCurrentPath(prev => prev ? { ...prev, d } : null);
  }, []);

  const handleEnd = useCallback((d: string) => {
    if (d) onPathAddedRef.current({ d, color: colorRef.current, strokeWidth: 5 });
    setCurrentPath(null);
  }, []);

  const panGesture = Gesture.Pan()
    .enabled(isDrawingMode)
    .onStart((e) => {
      pathD.value = `M ${e.x} ${e.y}`;
      runOnJS(handleStart)(e.x, e.y);
    })
    .onUpdate((e) => {
      pathD.value = `${pathD.value} L ${e.x} ${e.y}`;
      runOnJS(handleUpdate)(pathD.value);
    })
    .onEnd(() => {
      runOnJS(handleEnd)(pathD.value);
      pathD.value = '';
    });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={isDrawingMode ? 'auto' : 'none'}>
      <GestureDetector gesture={panGesture}>
        <View style={StyleSheet.absoluteFill}>
          <Svg height={height} width={width} style={StyleSheet.absoluteFill}>
            {paths.map((p, index) => (
              <Path
                key={index}
                d={p.d}
                stroke={p.color}
                strokeWidth={p.strokeWidth}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {currentPath && (
              <Path
                d={currentPath.d}
                stroke={currentPath.color}
                strokeWidth={currentPath.strokeWidth}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </Svg>
        </View>
      </GestureDetector>
    </View>
  );
}

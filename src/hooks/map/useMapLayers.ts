import { useState } from 'react';

export const LAYER_FILTERS = [
  { label: 'All', icon: 'layers', color: '#ffffff', activeBg: '#1d4ed8' },
  { label: 'Users', icon: 'group', color: '#3b82f6', activeBg: 'transparent' },
  { label: 'Events', icon: 'event', color: '#22c55e', activeBg: 'transparent' },
  { label: 'Dating', icon: 'favorite', color: '#ec4899', activeBg: 'transparent' },
  { label: 'Business', icon: 'storefront', color: '#f59e0b', activeBg: 'transparent' },
];

export function useMapLayers() {
  const [activeLayer, setActiveLayer] = useState('All');

  const getMarkerColor = (type: string) => {
    switch (type) {
      case 'event': return '#22c55e';
      case 'dating': return '#ec4899';
      case 'business': return '#f59e0b';
      case 'user': 
      default: return '#3b82f6';
    }
  };

  return { activeLayer, setActiveLayer, getMarkerColor };
}

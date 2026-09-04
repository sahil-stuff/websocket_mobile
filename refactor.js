import fs from 'fs';

const filePath = '/home/shahid/projects/WebSocket-Mobile/app/(tabs)/location/index.tsx';
let content = fs.readFileSync(filePath, 'utf-8');

const importLines = `import { LAYER_FILTERS, useMapLayers } from '../../../src/hooks/map/useMapLayers';
import { useMapState } from '../../../src/hooks/map/useMapState';
import { useMapData } from '../../../src/hooks/map/useMapData';
import { useRealTime } from '../../../src/hooks/map/useRealTime';
import { GhostModeBanner } from '../../../src/components/map/GhostModeBanner';
import { axiosClient } from '../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../src/core/api/endpoints';\n`;

content = content.replace(
  /const LAYER_FILTERS = \[[\s\S]*?\];\s*export default function LocationHubScreen\(\) \{/,
  importLines + '\nexport default function LocationHubScreen() {'
);

const stateAndEffectBlock = `  const { region, setRegion, currentLocation, handleCenterLocation } = useMapState();
  const { activeLayer, setActiveLayer, getMarkerColor } = useMapLayers();
  const { markers, setMarkers, loading } = useMapData(region, activeLayer);
  const { discoveryResults, activityFeed } = useRealTime(setMarkers, undefined);
  
  const [selectedCard, setSelectedCard] = useState<any>(null);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFabOpen, setIsFabOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<{ latitude: number; longitude: number; name: string } | null>(null);
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string } | null>(null);
  const [showRouteSheet, setShowRouteSheet] = useState(false);
  const [routeProfile, setRouteProfile] = useState<'driving' | 'walking' | 'cycling'>('driving');
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const loadRecentSearches = async () => {
      try {
        const stored = await AsyncStorage.getItem('@recent_searches');
        if (stored) {
          setRecentSearches(JSON.parse(stored));
        }
      } catch (err) {
        console.error('Failed to load recent searches', err);
      }
    };
    loadRecentSearches();
  }, []);`;

content = content.replace(
  /const \[activeLayer, setActiveLayer\] = useState[\s\S]*?const handleCenterLocation = \(\) => \{[\s\S]*?\}\n    \}\n  \};\n/,
  stateAndEffectBlock + '\n'
);

content = content.replace(
  /const getMarkerColor = \([\s\S]*?return '#3b82f6';\n    \}\n  \};\n/,
  '// getMarkerColor is provided by useMapLayers\n'
);

content = content.replace(
  /<SafeAreaView style=\{s.topOverlay\}>/,
  '<SafeAreaView style={s.topOverlay}>\n        <GhostModeBanner />'
);

fs.writeFileSync(filePath, content);
console.log('Successfully refactored index.tsx');

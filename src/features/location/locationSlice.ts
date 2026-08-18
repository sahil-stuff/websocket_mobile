import { createSlice, PayloadAction, createAsyncThunk } from '@reduxjs/toolkit';
import { axiosClient } from '../../core/api/axiosClient';
import { ENDPOINTS } from '../../core/api/endpoints';

interface Coordinates {
  latitude: number;
  longitude: number;
}

interface GeofenceZone {
  id: string;
  name: string;
  radius: number;
  latitude: number;
  longitude: number;
  isActive: boolean;
}

interface LocationState {
  currentLocation: Coordinates | null;
  ghostMode: boolean;
  precisionRadius: number; // in meters
  activeGeofences: GeofenceZone[];
  nearbyPlaces: any[];
  isLoading: boolean;
  error: string | null;
}

const initialState: LocationState = {
  currentLocation: null,
  ghostMode: false,
  precisionRadius: 200,
  activeGeofences: [],
  nearbyPlaces: [],
  isLoading: false,
  error: null,
};

export const updateLocation = createAsyncThunk(
  'location/updateLocation',
  async ({ latitude, longitude, accuracy }: { latitude: number; longitude: number; accuracy: number }, { rejectWithValue }) => {
    try {
      const response = await axiosClient.post(ENDPOINTS.LOCATION.UPDATE, { latitude, longitude, accuracy });
      return response.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to update location');
    }
  }
);

export const fetchNearbyPlaces = createAsyncThunk(
  'location/fetchNearbyPlaces',
  async (params: { lat: number, lng: number }, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.LOCATION.NEARBY, { params });
      return response.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch nearby places');
    }
  }
);

export const fetchGeofences = createAsyncThunk(
  'location/fetchGeofences',
  async (_, { rejectWithValue }) => {
    try {
      const response = await axiosClient.get(ENDPOINTS.LOCATION.GEOFENCES);
      return response.data.data;
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.message || 'Failed to fetch geofences');
    }
  }
);

export const locationSlice = createSlice({
  name: 'location',
  initialState,
  reducers: {
    setCurrentLocation: (state, action: PayloadAction<Coordinates>) => {
      state.currentLocation = action.payload;
    },
    toggleGhostMode: (state) => {
      state.ghostMode = !state.ghostMode;
    },
    setPrecisionRadius: (state, action: PayloadAction<number>) => {
      state.precisionRadius = action.payload;
    },
    setGeofences: (state, action: PayloadAction<GeofenceZone[]>) => {
      state.activeGeofences = action.payload;
    },
    setNearbyPlaces: (state, action: PayloadAction<any[]>) => {
      state.nearbyPlaces = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNearbyPlaces.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchNearbyPlaces.fulfilled, (state, action) => {
        state.isLoading = false;
        state.nearbyPlaces = action.payload;
      })
      .addCase(fetchNearbyPlaces.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      })
      .addCase(fetchGeofences.fulfilled, (state, action) => {
        state.activeGeofences = action.payload;
      });
  },
});

export const {
  setCurrentLocation,
  toggleGhostMode,
  setPrecisionRadius,
  setGeofences,
  setNearbyPlaces,
} = locationSlice.actions;

export default locationSlice.reducer;

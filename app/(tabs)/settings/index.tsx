import React from 'react';
import { View, Text, TouchableOpacity, Switch } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { logout } from '../../../src/features/auth/authSlice';
import { RootState } from '../../../src/store';

export default function SettingsScreen() {
  const dispatch = useDispatch();
  const { user } = useSelector((state: RootState) => state.auth);

  return (
    <View style={{ flex: 1, backgroundColor: '#090d16', padding: 16, paddingTop: 48 }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold', color: '#ffffff', marginBottom: 16 }}>Settings</Text>

      {/* User Profile Card */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          padding: 16,
          borderRadius: 20,
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.1)',
          marginBottom: 20,
        }}
      >
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: 26,
            backgroundColor: '#3b82f6',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 18 }}>HB</Text>
        </View>
        <View>
          <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 16 }}>hehe_beka</Text>
          <Text style={{ color: '#94a3b8', fontSize: 12 }}>bekajames@gmail.com</Text>
        </View>
      </View>

      {/* Preferences List */}
      <View
        style={{
          borderRadius: 20,
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.1)',
          overflow: 'hidden',
          marginBottom: 20,
        }}
      >
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: '#ffffff', fontSize: 14 }}>Dark Mode</Text>
          <Switch value={true} trackColor={{ false: '#334155', true: '#0d59f2' }} />
        </View>

        <TouchableOpacity style={{ padding: 16, borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.06)', flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: '#ffffff', fontSize: 14 }}>Security Questions & 2FA</Text>
          <Text style={{ color: '#94a3b8' }}>→</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        onPress={() => dispatch(logout())}
        style={{
          backgroundColor: 'rgba(239, 68, 68, 0.2)',
          borderWidth: 1,
          borderColor: '#ef4444',
          paddingVertical: 14,
          borderRadius: 14,
          alignItems: 'center',
        }}
      >
        <Text style={{ color: '#ef4444', fontWeight: 'bold', fontSize: 15 }}>Sign Out</Text>
      </TouchableOpacity>
    </View>
  );
}

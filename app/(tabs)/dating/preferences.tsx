import React, { useState } from 'react';
import type { UnknownAction } from 'redux';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { theme } from '../../../src/theme/tokens';
import { useToast } from '../../../src/context/ToastContext';

export default function DatingPreferencesScreen() {
  const router = useRouter();
  const { showSuccess, showInfo } = useToast();
  
  const [filters, setFilters] = useState({
    ageRange: [18, 50],
    distance: 50,
    genders: ['Male', 'Female', 'Non-binary'],
    lookingFor: 'Relationship',
    minCompatibility: 60,
  });

  const handleSave = () => {
    showSuccess('Your dating preferences have been updated');
    router.back();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <MaterialIcons name="arrow-back" size={24} color="#60a5fa" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Dating Preferences</Text>
        <TouchableOpacity onPress={handleSave} style={styles.saveBtn}>
          <Text style={styles.saveBtnText}>Save</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Who You're Looking For</Text>
        
        <View style={styles.field}>
          <Text style={styles.label}>LOOKING FOR</Text>
          <View style={styles.radioGroup}>
            {['Relationship', 'Casual', 'Friendship', 'Not Sure'].map((option) => (
              <TouchableOpacity
                key={option}
                onPress={() => setFilters(prev => ({ ...prev, lookingFor: option }))}
                style={[styles.radioBtn, filters.lookingFor === option && styles.radioBtnActive]}
              >
                <Text style={[styles.radioText, filters.lookingFor === option && styles.radioTextActive]}>{option}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>GENDERS</Text>
          <View style={styles.radioGroup}>
            {['Male', 'Female', 'Non-binary', 'Everyone'].map((option) => (
              <TouchableOpacity
                key={option}
                onPress={() => {
                  const currentGenders = filters.genders;
                  if (option === 'Everyone') {
                    setFilters(prev => ({ ...prev, genders: ['Male', 'Female', 'Non-binary'] }));
                  } else if (currentGenders.includes(option)) {
                    setFilters(prev => ({ ...prev, genders: currentGenders.filter(g => g !== option) }));
                  } else {
                    setFilters(prev => ({ ...prev, genders: [...currentGenders, option] }));
                  }
                }}
                style={[styles.radioBtn, filters.genders.includes(option) && styles.radioBtnActive]}
              >
                <Text style={[styles.radioText, filters.genders.includes(option) && styles.radioTextActive]}>{option}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Filters</Text>
        
        <View style={styles.field}>
          <Text style={styles.label}>AGE RANGE</Text>
          <View style={styles.rangeContainer}>
            <Text style={styles.rangeLabel}>{filters.ageRange[0]} - {filters.ageRange[1]}</Text>
          </View>
          <Text style={styles.rangeHint}>Slide to adjust (18-99)</Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>MAX DISTANCE</Text>
          <View style={styles.rangeContainer}>
            <Text style={styles.rangeLabel}>{filters.distance} km</Text>
          </View>
          <Text style={styles.rangeHint}>Slide to adjust (1-100 km)</Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>MIN COMPATIBILITY</Text>
          <View style={styles.rangeContainer}>
            <Text style={styles.rangeLabel}>{filters.minCompatibility}%</Text>
          </View>
          <Text style={styles.rangeHint}>Slide to adjust (50-99%)</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Advanced</Text>
        
        <TouchableOpacity style={styles.advancedRow} onPress={() => showInfo('Hide your profile from people you already know (Coming soon)')}>
          <MaterialIcons name="visibility-off" size={24} color="#60a5fa" />
          <Text style={styles.advancedText}>Hide from contacts</Text>
          <MaterialIcons name="chevron-right" size={20} color="#64748b" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.advancedRow} onPress={() => showInfo('Control who sees your profile (Coming soon)')}>
          <MaterialIcons name="privacy-tip" size={24} color="#60a5fa" />
          <Text style={styles.advancedText}>Profile visibility</Text>
          <MaterialIcons name="chevron-right" size={20} color="#64748b" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.advancedRow} onPress={() => showInfo('Reset all preferences to defaults (Coming soon)')}>
          <MaterialIcons name="restore" size={24} color="#ef4444" />
          <Text style={{ ...styles.advancedText, color: '#ef4444' }}>Reset preferences</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const current = {
  genders: ['Male', 'Female', 'Non-binary']
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  content: {
    padding: 20,
    paddingBottom: 40,
    gap: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
    marginHorizontal: -20,
    paddingHorizontal: 20,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  saveBtn: {
    backgroundColor: '#f43f5e',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  section: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 20,
    padding: 20,
    gap: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 8,
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#cbd5e1',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  radioGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  radioBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 20,
  },
  radioBtnActive: {
    backgroundColor: 'rgba(244, 63, 94, 0.2)',
    borderColor: '#f43f5e',
  },
  radioText: {
    fontSize: 13,
    color: '#cbd5e1',
    fontWeight: '500',
  },
  radioTextActive: {
    color: '#f43f5e',
    fontWeight: 'bold',
  },
  rangeContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rangeLabel: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#f43f5e',
  },
  rangeHint: {
    fontSize: 11,
    color: '#64748b',
  },
  advancedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  advancedText: {
    fontSize: 15,
    color: '#cbd5e1',
    flex: 1,
  },
});

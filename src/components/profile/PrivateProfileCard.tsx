import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

interface PrivateProfileCardProps {
  userName?: string;
  isRequested?: boolean;
  onAddFriend?: () => void;
}

export const PrivateProfileCard: React.FC<PrivateProfileCardProps> = ({
  userName = 'This user',
  isRequested = false,
  onAddFriend
}) => {
  return (
    <View style={styles.card}>
      <View style={styles.iconCircle}>
        <MaterialIcons name="lock" size={32} color="#3b82f6" />
      </View>
      <Text style={styles.title}>This Account is Private</Text>
      <Text style={styles.subtitle}>
        Connect with {userName} to see their photos, activity, stories, and profile details.
      </Text>

      {onAddFriend && (
        <TouchableOpacity
          onPress={onAddFriend}
          disabled={isRequested}
          style={[styles.button, isRequested && styles.buttonDisabled]}
        >
          <MaterialIcons
            name={isRequested ? 'hourglass-empty' : 'person-add'}
            size={18}
            color="#ffffff"
            style={{ marginRight: 6 }}
          />
          <Text style={styles.buttonText}>
            {isRequested ? 'Request Sent' : 'Add Friend'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 20
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14
  },
  title: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
    paddingHorizontal: 10
  },
  button: {
    backgroundColor: '#3b82f6',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12
  },
  buttonDisabled: {
    backgroundColor: '#475569',
    opacity: 0.8
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 14
  }
});

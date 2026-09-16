import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, FlatList, TextInput, ActivityIndicator, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { axiosClient } from '../../core/api/axiosClient';
import ModalWrapper from '../ui/ModalWrapper';

interface UserItem {
  _id: string;
  username: string;
  handle?: string;
  profilePicture?: string;
}

interface MentionPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (user: UserItem) => void;
}

export default function MentionPickerModal({ visible, onClose, onSelect }: MentionPickerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      handleSearch('');
    }
  }, [visible]);

  const handleSearch = async (text: string) => {
    setSearchQuery(text);
    setLoading(true);
    try {
      const response = await axiosClient.get(`/users/search?q=${encodeURIComponent(text)}`);
      if (response.data.success) {
        setUsers(response.data.users || response.data.data || []);
      }
    } catch (e) {
      console.error('Failed to search users', e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalWrapper visible={visible} title="Mention" onClose={onClose} maxModalHeight="80%">
      <View style={styles.searchContainer}>
        <Text style={{ color: '#fff', fontSize: 18, marginRight: 5 }}>@</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Search people..."
          placeholderTextColor="#888"
          value={searchQuery}
          onChangeText={handleSearch}
          autoCapitalize="none"
        />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#0d59f2" style={{ marginTop: 50 }} />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item, index) => item._id || index.toString()}
          renderItem={({ item }) => (
            <TouchableOpacity 
              style={styles.item}
              onPress={() => onSelect(item)}
            >
              {item.profilePicture ? (
                <Image source={{ uri: item.profilePicture }} style={styles.avatar} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Ionicons name="person" size={24} color="#fff" />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={1}>{item.username}</Text>
                <Text style={styles.itemHandle} numberOfLines={1}>@{item.handle || item.username}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </ModalWrapper>
  );
}

const styles = StyleSheet.create({
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1e293b',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '80%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  title: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    margin: 20,
    paddingHorizontal: 15,
    borderRadius: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 15,
  },
  avatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#334155',
    marginRight: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  itemName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  itemHandle: {
    color: '#aaa',
    fontSize: 14,
    marginTop: 4,
  },
});

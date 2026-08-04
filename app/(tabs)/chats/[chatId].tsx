import React, { useState } from 'react';
import { View, Text, FlatList, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, Image } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '../../../src/store';
import { fetchMessages, sendMessage } from '../../../src/features/chat/chatSlice';

export default function DirectChatWindowScreen() {
  const { chatId } = useLocalSearchParams();
  const router = useRouter();
  const dispatch = useDispatch<any>();

  const [inputContent, setInputContent] = useState('');
  const { messagesByChat } = useSelector((state: RootState) => state.chat);
  const messages = messagesByChat[chatId as string] || [];

  React.useEffect(() => {
    if (chatId) {
      dispatch(fetchMessages(chatId as string));
    }
  }, [chatId, dispatch]);

  const handleSendMessage = () => {
    if (!inputContent.trim()) return;
    dispatch(sendMessage({ chatId: chatId as string, content: inputContent.trim() }));
    setInputContent('');
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#090d16' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Sleek Glass Nav Header matching mobile-preview.html */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 48,
          paddingBottom: 14,
          paddingHorizontal: 16,
          backgroundColor: 'rgba(15, 23, 42, 0.85)',
          borderBottomWidth: 1,
          borderBottomColor: 'rgba(255, 255, 255, 0.1)',
        }}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingVertical: 6,
            paddingHorizontal: 10,
            borderRadius: 12,
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.1)',
          }}
        >
          <Text style={{ color: '#60a5fa', fontSize: 13, fontWeight: 'bold' }}>← Back</Text>
        </TouchableOpacity>

        {/* User Info Pill */}
        <TouchableOpacity 
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
          onPress={() => {
            // @ts-ignore
            const uid = typeof otherUser !== 'undefined' ? otherUser?._id : 'unknown';
            router.push(`/(tabs)/profile/${uid}` as any);
          }}
        >
          <View style={{ position: 'relative' }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: '#3b82f6',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>YA</Text>
            </View>
            <View
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: '#22c55e',
                borderWidth: 2,
                borderColor: '#090d16',
              }}
            />
          </View>
          <View>
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15 }}>
              Yo_Aevin
            </Text>
            <Text style={{ color: '#4ade80', fontSize: 10 }}>● Online</Text>
          </View>
        </TouchableOpacity>

        {/* Call & Info Action Shortcuts */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            onPress={() => router.push(`/call/${chatId}?type=audio&chatName=${encodeURIComponent(otherUser?.name || 'User')}` as any)}
            style={{ padding: 8 }}
          >
            <MaterialIcons name="local-phone" size={24} color="#3b82f6" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push(`/call/${chatId}?type=video&chatName=${encodeURIComponent(otherUser?.name || 'User')}` as any)}
            style={{ padding: 8 }}
          >
            <MaterialIcons name="videocam" size={26} color="#3b82f6" />
          </TouchableOpacity>
          <TouchableOpacity
            style={{
              width: 36, height: 36, borderRadius: 18,
              backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)',
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#ffffff', fontSize: 16 }}>⋮</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Messages List matching glass card styling */}
      <FlatList
        data={messages}
        keyExtractor={(item) => item._id}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        renderItem={({ item }) => {
          const isMe = item.sender === 'me' || item.sender === 'u1'; // 'u1' is current user ID in mock auth
          return (
            <View
              style={{
                alignSelf: isMe ? 'flex-end' : 'flex-start',
                backgroundColor: isMe ? '#0d59f2' : 'rgba(255, 255, 255, 0.08)',
                paddingHorizontal: 16,
                paddingVertical: 12,
                borderRadius: 20,
                borderBottomRightRadius: isMe ? 4 : 20,
                borderBottomLeftRadius: !isMe ? 4 : 20,
                borderWidth: 1,
                borderColor: isMe ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.1)',
                maxWidth: '82%',
                shadowColor: isMe ? '#0d59f2' : '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.2,
                shadowRadius: 8,
                elevation: 4,
              }}
            >
              <Text style={{ color: '#ffffff', fontSize: 14, lineHeight: 20 }}>{item.content}</Text>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 6,
                  gap: 8,
                }}
              >
                <Text style={{ color: isMe ? '#93c5fd' : '#94a3b8', fontSize: 10 }}>{item.createdAt}</Text>
                {item.reactions && item.reactions.length > 0 && (
                  <View
                    style={{
                      backgroundColor: 'rgba(0, 0, 0, 0.3)',
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: 'rgba(255, 255, 255, 0.1)',
                    }}
                  >
                    <Text style={{ fontSize: 11 }}>{item.reactions[0].emoji}</Text>
                  </View>
                )}
              </View>
            </View>
          );
        }}
      />

      {/* Input Bar matching glass container design */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          padding: 14,
          backgroundColor: 'rgba(15, 23, 42, 0.85)',
          borderTopWidth: 1,
          borderTopColor: 'rgba(255, 255, 255, 0.1)',
          gap: 10,
        }}
      >
        <TouchableOpacity style={{ padding: 8 }}>
          <Text style={{ fontSize: 20 }}>📎</Text>
        </TouchableOpacity>
        
        <TextInput
          value={inputContent}
          onChangeText={setInputContent}
          placeholder="Type a message..."
          placeholderTextColor="#64748b"
          style={{
            flex: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.06)',
            borderColor: 'rgba(255, 255, 255, 0.12)',
            borderWidth: 1,
            borderRadius: 24,
            paddingHorizontal: 18,
            paddingVertical: 12,
            color: '#ffffff',
            fontSize: 14,
          }}
        />

        <TouchableOpacity style={{ padding: 8 }}>
          <Text style={{ fontSize: 20 }}>😊</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleSendMessage}
          disabled={!inputContent.trim()}
          style={{
            backgroundColor: inputContent.trim() ? '#0d59f2' : 'rgba(13, 89, 242, 0.3)',
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#0d59f2',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.4,
            shadowRadius: 10,
            elevation: 6,
          }}
        >
          <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 18 }}>↑</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

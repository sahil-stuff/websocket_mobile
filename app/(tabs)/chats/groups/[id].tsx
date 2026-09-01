import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, Alert, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDispatch, useSelector } from 'react-redux';
import { Feather, MaterialIcons, Ionicons } from '@expo/vector-icons';
import { RootState, AppDispatch } from '../../../../src/store';
import {
  fetchGroupDetail,
  fetchGroupMessages,
  sendGroupMessage,
} from '../../../../src/features/groups/groupSlice';
import { socketClient } from '../../../../src/core/socket/socketClient';
import { axiosClient } from '../../../../src/core/api/axiosClient';
import { ENDPOINTS } from '../../../../src/core/api/endpoints';

export default function GroupChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const flatListRef = useRef<FlatList>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentUser = useSelector((s: RootState) => s.auth.user);
  const group = useSelector((s: RootState) => s.groups.currentGroup);
  const messages = useSelector((s: RootState) => s.groups.messages[id] || []);
  const typingUsers = useSelector((s: RootState) => s.groups.typingUsers[id] || []);

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [editingMessage, setEditingMessage] = useState<any>(null);

  useEffect(() => {
    if (!id) return;
    dispatch(fetchGroupDetail(id));
    dispatch(fetchGroupMessages(id));

    const socket = socketClient.getSocket();
    if (socket) socket.emit('group:join', { groupId: id });

    return () => {
      if (socket) socket.emit('group:leave', { groupId: id });
    };
  }, [id, dispatch]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: false }), 100);
    }
  }, [messages.length]);

  const emitTyping = () => {
    const socket = socketClient.getSocket();
    if (!socket) return;
    socket.emit('group:typing', { groupId: id, isTyping: true });
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      socket.emit('group:typing', { groupId: id, isTyping: false });
    }, 2000);
  };

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || sending) return;

    if (editingMessage) {
      try {
        await axiosClient.patch(ENDPOINTS.GROUPS.EDIT_MESSAGE(id, editingMessage._id), { content: text });
        setEditingMessage(null);
        setInputText('');
      } catch {
        Alert.alert('Error', 'Failed to edit message');
      }
      return;
    }

    setSending(true);
    setInputText('');
    try {
      await dispatch(sendGroupMessage({ groupId: id, content: text })).unwrap();
      flatListRef.current?.scrollToEnd({ animated: true });
    } catch (e: any) {
      Alert.alert('Error', e || 'Failed to send message');
      setInputText(text);
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = (msgId: string) => {
    Alert.alert('Delete Message', 'Delete this message for everyone?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await axiosClient.delete(ENDPOINTS.GROUPS.DELETE_MESSAGE(id, msgId));
          } catch {
            Alert.alert('Error', 'Failed to delete message');
          }
        },
      },
    ]);
  };

  const renderMessage = useCallback(({ item }: { item: any }) => {
    const isMe = (item.sender?._id || item.senderId) === currentUser?._id;
    return (
      <TouchableOpacity
        activeOpacity={0.8}
        onLongPress={() => isMe && Alert.alert('Message', undefined, [
          { text: 'Edit', onPress: () => { setEditingMessage(item); setInputText(item.content); } },
          { text: 'Delete', style: 'destructive', onPress: () => handleDeleteMessage(item._id) },
          { text: 'Cancel', style: 'cancel' },
        ])}
        style={[s.msgRow, isMe && s.msgRowMe]}
      >
        {!isMe && (
          <View style={s.msgAvatar}>
            <Text style={s.msgAvatarText}>{item.sender?.name?.[0]?.toUpperCase() || '?'}</Text>
          </View>
        )}
        <View style={[s.bubble, isMe ? s.bubbleMe : s.bubbleThem]}>
          {!isMe && <Text style={s.senderName}>{item.sender?.name || 'Unknown'}</Text>}
          <Text style={s.msgText}>{item.content}</Text>
          <Text style={s.msgTime}>
            {item.createdAt ? new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
          </Text>
        </View>
      </TouchableOpacity>
    );
  }, [currentUser?._id]);

  const MembersModal = () => (
    <Modal visible={showMembers} transparent animationType="slide" onRequestClose={() => setShowMembers(false)}>
      <View style={s.modalOverlay}>
        <View style={s.membersCard}>
          <View style={s.membersHeader}>
            <Text style={s.membersTitle}>Members ({group?.members?.length ?? 0})</Text>
            <TouchableOpacity onPress={() => setShowMembers(false)}>
              <Feather name="x" size={20} color="#94a3b8" />
            </TouchableOpacity>
          </View>
          <FlatList
            data={group?.members || []}
            keyExtractor={item => item._id || item.userId}
            renderItem={({ item }) => (
              <View style={s.memberRow}>
                <View style={s.memberAvatar}>
                  <Text style={s.memberAvatarText}>{item.name?.[0]?.toUpperCase() || '?'}</Text>
                </View>
                <View>
                  <Text style={s.memberName}>{item.name || item.displayName}</Text>
                  <Text style={s.memberRole}>{item.role || 'member'}</Text>
                </View>
                {item.isOnline && <View style={s.onlineDot} />}
              </View>
            )}
          />
        </View>
      </View>
    </Modal>
  );

  if (!group && messages.length === 0) {
    return (
      <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color="#0d59f2" />
      </View>
    );
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color="#f1f5f9" />
        </TouchableOpacity>
        <TouchableOpacity style={s.headerInfo} onPress={() => setShowMembers(true)}>
          <View style={s.headerAvatar}>
            <Text style={s.headerAvatarText}>{group?.name?.[0]?.toUpperCase() || 'G'}</Text>
          </View>
          <View>
            <Text style={s.headerName} numberOfLines={1}>{group?.name || 'Group'}</Text>
            <Text style={s.headerMeta}>{group?.members?.length ?? 0} members</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setShowMembers(true)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <MaterialIcons name="group" size={22} color="#94a3b8" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}>
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={item => item._id}
          renderItem={renderMessage}
          contentContainerStyle={s.messageList}
          ListEmptyComponent={
            <View style={s.empty}>
              <MaterialIcons name="chat-bubble-outline" size={40} color="#1e3a5f" />
              <Text style={s.emptyText}>No messages yet. Say hello!</Text>
            </View>
          }
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
        />

        {typingUsers.length > 0 && (
          <Text style={s.typingIndicator}>
            {typingUsers.length === 1 ? 'Someone is typing...' : `${typingUsers.length} people are typing...`}
          </Text>
        )}

        {editingMessage && (
          <View style={s.editBanner}>
            <Feather name="edit-2" size={14} color="#0d59f2" />
            <Text style={s.editBannerText} numberOfLines={1}>Editing: {editingMessage.content}</Text>
            <TouchableOpacity onPress={() => { setEditingMessage(null); setInputText(''); }}>
              <Feather name="x" size={16} color="#94a3b8" />
            </TouchableOpacity>
          </View>
        )}

        <View style={s.inputRow}>
          <TextInput
            style={s.input}
            placeholder="Message..."
            placeholderTextColor="#64748b"
            value={inputText}
            onChangeText={text => { setInputText(text); emitTyping(); }}
            multiline
            maxLength={2000}
          />
          <TouchableOpacity
            style={[s.sendBtn, (!inputText.trim() || sending) && s.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!inputText.trim() || sending}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {sending
              ? <ActivityIndicator size="small" color="#fff" />
              : <Ionicons name="send" size={18} color="#fff" />}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <MembersModal />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090d16' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)', gap: 10 },
  headerInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(13,89,242,0.2)', alignItems: 'center', justifyContent: 'center' },
  headerAvatarText: { color: '#0d59f2', fontWeight: '700', fontSize: 14 },
  headerName: { color: '#f1f5f9', fontWeight: '600', fontSize: 15 },
  headerMeta: { color: '#64748b', fontSize: 11 },
  messageList: { paddingHorizontal: 12, paddingVertical: 16, flexGrow: 1 },
  msgRow: { flexDirection: 'row', marginBottom: 8, alignItems: 'flex-end' },
  msgRowMe: { flexDirection: 'row-reverse' },
  msgAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(99,102,241,0.2)', alignItems: 'center', justifyContent: 'center', marginRight: 6, marginBottom: 2 },
  msgAvatarText: { color: '#818cf8', fontWeight: '700', fontSize: 11 },
  bubble: { maxWidth: '72%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMe: { backgroundColor: '#0d59f2', borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: 'rgba(15,23,42,0.9)', borderBottomLeftRadius: 4 },
  senderName: { color: '#818cf8', fontSize: 11, fontWeight: '600', marginBottom: 2 },
  msgText: { color: '#f1f5f9', fontSize: 14, lineHeight: 20 },
  msgTime: { color: 'rgba(255,255,255,0.4)', fontSize: 10, marginTop: 2, textAlign: 'right' },
  typingIndicator: { color: '#64748b', fontSize: 12, paddingHorizontal: 16, paddingVertical: 4, fontStyle: 'italic' },
  editBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: 'rgba(13,89,242,0.1)', borderTopWidth: 1, borderTopColor: 'rgba(13,89,242,0.2)' },
  editBannerText: { flex: 1, color: '#94a3b8', fontSize: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', gap: 10 },
  input: { flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', color: '#f1f5f9', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, maxHeight: 120, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  sendBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#0d59f2', alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { backgroundColor: 'rgba(13,89,242,0.3)' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: '#64748b', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  membersCard: { backgroundColor: '#0f172a', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '70%' },
  membersHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  membersTitle: { color: '#f1f5f9', fontSize: 16, fontWeight: '700' },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  memberAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(13,89,242,0.2)', alignItems: 'center', justifyContent: 'center' },
  memberAvatarText: { color: '#0d59f2', fontWeight: '700', fontSize: 13 },
  memberName: { color: '#f1f5f9', fontWeight: '600', fontSize: 14 },
  memberRole: { color: '#64748b', fontSize: 12, textTransform: 'capitalize' },
  onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22c55e', marginLeft: 'auto' },
});

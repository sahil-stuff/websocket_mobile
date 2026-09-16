import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, Text, Button, FlatList, Modal, TouchableOpacity, TextInput } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { 
  fetchBreakoutRooms, 
  createBreakoutRoom, 
  joinBreakoutRoom, 
  leaveBreakoutRoom,
  setCurrentBreakoutRoom
} from '../../../src/features/meetings/meetingsSlice';
import { socketClient } from '../../../src/core/socket/socketClient';

import ModalWrapper from '../../../src/components/ui/ModalWrapper';

const EMPTY_ROOMS: any[] = [];

export default function BreakoutRoomScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const router = useRouter();
  const dispatch = useDispatch();
  const socket = socketClient.getSocket();
  
  const rawRooms = useSelector((state: any) => state.meetings?.breakoutRooms);
  const breakoutRooms = rawRooms || EMPTY_ROOMS;
  const currentBreakout = useSelector((state: any) => state.meetings?.currentBreakoutRoom);
  const [isHost, setIsHost] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [roomName, setRoomName] = useState('');

  useEffect(() => {
    if (roomId) {
      dispatch(fetchBreakoutRooms(roomId) as any);
    }
    
    setIsHost(true); 
    
    const handleBreakoutCreated = () => {
      if (roomId) dispatch(fetchBreakoutRooms(roomId) as any);
    };

    const handleBreakoutJoined = (data: any) => {
      if (data?.roomId) {
        dispatch(setCurrentBreakoutRoom(data.roomId));
      }
    };

    const handleBreakoutLeft = () => {
      dispatch(setCurrentBreakoutRoom(null));
      router.back();
    };

    const handleBreakoutEnded = (data: any) => {
      if (roomId) dispatch(fetchBreakoutRooms(roomId) as any);
      if (data?.breakoutRoomId === currentBreakout) {
        dispatch(setCurrentBreakoutRoom(null));
        router.back();
      }
    };

    socket?.on('breakout:created', handleBreakoutCreated);
    socket?.on('breakout:joined', handleBreakoutJoined);
    socket?.on('breakout:left', handleBreakoutLeft);
    socket?.on('breakout:ended', handleBreakoutEnded);
    
    return () => {
      socket?.off('breakout:created', handleBreakoutCreated);
      socket?.off('breakout:joined', handleBreakoutJoined);
      socket?.off('breakout:left', handleBreakoutLeft);
      socket?.off('breakout:ended', handleBreakoutEnded);
    };
  }, [dispatch, roomId, socket, currentBreakout]);

  const handleCreateBreakout = async () => {
    if (!roomName.trim() || !roomId) return;
    
    try {
      await dispatch(createBreakoutRoom({
        meetingId: roomId,
        name: roomName.trim(),
      }) as any).unwrap();
      
      setShowCreateModal(false);
      setRoomName('');
    } catch (error) {
      console.error('Failed to create breakout room:', error);
    }
  };

  const handleJoinBreakout = async (breakoutRoomId: string) => {
    if (!roomId) return;
    try {
      await dispatch(joinBreakoutRoom({
        meetingId: roomId,
        breakoutRoomId,
      }) as any).unwrap();
    } catch (error) {
      console.error('Failed to join breakout room:', error);
    }
  };

  const handleLeaveBreakout = async () => {
    if (!currentBreakout) return;
    try {
      await dispatch(leaveBreakoutRoom({
        breakoutRoomId: currentBreakout as string,
      }) as any).unwrap();
    } catch (error) {
      console.error('Failed to leave breakout room:', error);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#0f172a', padding: 16 }}>
      {/* Header */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>Breakout Rooms</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button 
            title="Create Room" 
            disabled={!isHost}
            onPress={() => setShowCreateModal(true)}
          />
          <Button 
            title="Back" 
            onPress={() => router.back()}
          />
        </View>
      </View>

      {/* Create Breakout Modal */}
      <ModalWrapper visible={showCreateModal} title="Create Breakout Room" onClose={() => setShowCreateModal(false)}>
        <TextInput
          placeholder="Room name"
          placeholderTextColor="#64748b"
          value={roomName}
          onChangeText={setRoomName}
          style={{ 
            backgroundColor: '#334155', 
            borderRadius: 8, 
            padding: 12, 
            color: '#fff', 
            marginBottom: 16 
          }}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
          <Button 
            title="Cancel" 
            onPress={() => setShowCreateModal(false)}
          />
          <Button 
            title="Create" 
            onPress={handleCreateBreakout}
          />
        </View>
      </ModalWrapper>

      {/* Breakout Rooms List */}
      <View style={{ flex: 1 }}>
        {isHost ? (
          <Text style={{ color: '#94a3b8', fontSize: 14, marginBottom: 12 }}>Host Controls:</Text>
        ) : null}
        
        <FlatList
          data={breakoutRooms}
          keyExtractor={(item, index) => item.id || item._id || index.toString()}
          renderItem={({ item }) => (
            <View style={{ 
              backgroundColor: '#1e293b', 
              borderRadius: 12, 
              padding: 16, 
              marginBottom: 12,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <View>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>{item.name || 'Breakout Room'}</Text>
                <Text style={{ color: '#94a3b8', fontSize: 12 }}>
                  {item.participantCount || item.participants?.length || 0} participants
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button 
                  title="Join" 
                  onPress={() => handleJoinBreakout(item.id || item._id)}
                  color="#3b82f6"
                />
              </View>
            </View>
          )}
          ListEmptyComponent={
            <Text style={{ 
              textAlign: 'center', 
              color: '#64748b', 
              marginTop: 40,
              fontSize: 14
            }}>
              No breakout rooms created yet
            </Text>
          }
        />
      </View>
      
      {/* Leave button if in a breakout room */}
      {currentBreakout && (
        <TouchableOpacity 
          style={{ marginTop: 20, backgroundColor: '#ef4444', padding: 14, borderRadius: 10, alignItems: 'center' }}
          onPress={handleLeaveBreakout}
        >
          <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 15 }}>Leave Breakout Room</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
import React, { useRef, useState, useEffect, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, Modal, ScrollView, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { Feather } from '@expo/vector-icons';
import { socketClient } from '../../core/socket/socketClient';
import { useSelector } from 'react-redux';
import { RootState } from '../../store';
import * as ImagePicker from 'expo-image-picker';
import { getFabricWhiteboardHtml } from './WhiteboardFabricHtml';
import { useToast } from '../../context/ToastContext';

interface StrokePoint {
  x: number;
  y: number;
}

interface WhiteboardStroke {
  id: string;
  userId: string;
  userName: string;
  points: StrokePoint[];
  color: string;
  colorName: string;
  emoji: string;
  tool: 'pen' | 'eraser';
  lineWidth: number;
  timestamp: number;
}

export default function Whiteboard({ 
  meetingId, 
  participants = [],
  onSessionEnded 
}: { 
  meetingId: string, 
  participants?: any[],
  onSessionEnded?: () => void
}) {
  const webviewRef = useRef<WebView>(null);
  const { showSuccess, showInfo } = useToast();
  const [showInvite, setShowInvite] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [currentColor, setCurrentColor] = useState('#000000');
  const [currentColorName, setCurrentColorName] = useState('Black');
  const [currentTool, setCurrentTool] = useState<'pen' | 'eraser' | 'text' | 'shape' | 'sticky' | 'pan'>('pen');
  const [brushSize, setBrushSize] = useState<'small' | 'medium' | 'large'>('medium');
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [myColor, setMyColor] = useState<string | null>(null);
  const [myColorName, setMyColorName] = useState<string | null>(null);
  const [myEmoji, setMyEmoji] = useState<string | null>(null);
  const userIdRef = useRef<string>(`${Date.now()}-${Math.random().toString(36).substr(2, 9)}`);
  const authUser = useSelector((state: RootState) => state.auth.user);

  // Available colors for the palette (fallback if server doesn't assign)
  const colors = [
    { value: '#000000', name: 'Black', emoji: '⚫' },
    { value: '#ef4444', name: 'Red', emoji: '🔴' },
    { value: '#3b82f6', name: 'Blue', emoji: '🔵' },
    { value: '#10b981', name: 'Green', emoji: '🟢' },
    { value: '#f59e0b', name: 'Amber', emoji: '🟡' },
    { value: '#8b5cf6', name: 'Purple', emoji: '🟣' },
    { value: '#ec4899', name: 'Pink', emoji: '🩷' },
    { value: '#06b6d4', name: 'Cyan', emoji: '🔷' },
  ];

  // Connect to whiteboard via socket (using singleton socketClient)
  useEffect(() => {
    const socket = socketClient.getSocket();
    if (!socket) {
      console.warn('[Whiteboard] Socket not available, retrying...');
      const timer = setTimeout(() => {
        const retrySocket = socketClient.getSocket();
        if (retrySocket) {
          console.log('[Whiteboard] Socket available on retry');
        }
      }, 1000);
      return () => clearTimeout(timer);
    }

    // Join whiteboard room with userName
    const userName = authUser?.name || authUser?.handle || 'User';
    socket.emit('whiteboard:join', { meetingId, userId: userIdRef.current, userName });

    const handleUserJoined = (data: { userId: string; userName: string; color: string; colorName: string; emoji: string }) => {
      if (data.userId === userIdRef.current) {
        setMyColor(data.color);
        setMyColorName(data.colorName);
        setMyEmoji(data.emoji);
        setCurrentColor(data.color);
        setCurrentColorName(data.colorName);
        webviewRef.current?.postMessage(JSON.stringify({
          type: 'SET_TOOL',
          tool: currentTool,
          color: data.color,
        }));
        return;
      }
      console.log('[Whiteboard] User joined:', data);
    };

    const handleUserLeft = (data: { userId: string }) => {
      console.log('[Whiteboard] User left:', data);
    };

    const handleRemoteDraw = (data: { userId: string; action: string; data: any; timestamp: string }) => {
      if (data.userId === userIdRef.current) return;
      console.log('[Whiteboard] Received remote draw:', data);
      webviewRef.current?.postMessage(JSON.stringify({ type: 'REMOTE_DRAW', action: data.action, data: data.data }));
    };

    const handleRemoteClear = (data: { userId: string }) => {
      console.log('[Whiteboard] Remote clear received');
      webviewRef.current?.postMessage(JSON.stringify({ type: 'CLEAR' }));
    };

    const handleSessionEnded = (data: { endedBy: string }) => {
      console.log('[Whiteboard] Session ended by:', data.endedBy);
      showInfo('The host has ended the whiteboard session.');
      if (onSessionEnded) {
        onSessionEnded();
      }
    };

    const handleConnect = () => setIsConnected(true);
    const handleDisconnect = () => setIsConnected(false);

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('whiteboard:user-joined', handleUserJoined);
    socket.on('whiteboard:user-left', handleUserLeft);
    socket.on('whiteboard:remote-draw', handleRemoteDraw);
    socket.on('whiteboard:remote-clear', handleRemoteClear);
    socket.on('whiteboard:session-ended', handleSessionEnded);

    if (socket.connected) {
      setIsConnected(true);
    }

    return () => {
      socket.off('whiteboard:user-joined', handleUserJoined);
      socket.off('whiteboard:user-left', handleUserLeft);
      socket.off('whiteboard:remote-draw', handleRemoteDraw);
      socket.off('whiteboard:remote-clear', handleRemoteClear);
      socket.off('whiteboard:session-ended', handleSessionEnded);
      socket.emit('whiteboard:leave', { meetingId, userId: userIdRef.current, userName });
      setIsConnected(false);
    };
  }, [meetingId, authUser, currentTool, onSessionEnded]);

  const handleWebViewMessage = useCallback((event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      console.log('[Whiteboard RN] Received message:', data.type);
      const socket = socketClient.getSocket();
      if (!socket || !socket.connected) return;

      if (data.type === 'FABRIC_EVENT') {
        if (data.event === 'draw') {
          socket.emit('whiteboard:draw', { meetingId, action: 'add', data: data.data });
        } else if (data.event === 'modify') {
          socket.emit('whiteboard:modify', { meetingId, objectId: data.objectId, changes: data.changes });
        }
      } else if (data.type === 'TICTACTOE_WIN') {
        showInfo('🎉 Tic-Tac-Toe Winner! ' + data.winner + ' won via ' + data.winType);
      }
    } catch (e) {
      console.error('[Whiteboard] Error parsing WebView message:', e);
    }
  }, [meetingId]);

  // Send current tool/color to WebView when changed
  useEffect(() => {
    const colorToUse = myColor || currentColor;
    const brushSizeMap = { small: 2, medium: 5, large: 12 };
    webviewRef.current?.postMessage(JSON.stringify({
      type: 'SET_TOOL',
      tool: currentTool,
      color: colorToUse,
      brushWidth: brushSizeMap[brushSize],
    }));
  }, [currentTool, currentColor, myColor, brushSize]);

  // Clear the whiteboard
  const handleClear = useCallback(() => {
    setStrokes([]);
    webviewRef.current?.postMessage(JSON.stringify({ type: 'CLEAR' }));

    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:clear', { meetingId });
    }
  }, [meetingId]);

  // Send invites (uses voice channel handler API)
  const handleSendInvites = useCallback(() => {
    if (selectedUsers.length === 0) return;

    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:invite', {
        meetingId,
        invitedUsers: selectedUsers
      });
    }
    showSuccess('Invitations sent!');
    setShowInvite(false);
    setSelectedUsers([]);
  }, [meetingId, selectedUsers]);

  // End session (host only)
  const handleEndSession = useCallback(() => {
    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:end-session', { meetingId });
    }
  }, [meetingId]);

  // Image Picker
  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.5,
      base64: true,
    });
    if (!result.canceled && result.assets && result.assets[0].base64) {
      const base64Str = 'data:image/jpeg;base64,' + result.assets[0].base64;
      webviewRef.current?.postMessage(JSON.stringify({ type: 'ADD_IMAGE', base64: base64Str }));
    }
  };

  const html = getFabricWhiteboardHtml();

  return (
    <View style={s.container}>
      {/* Top Bar */}
      <View style={s.topBar}>
        <Text style={s.title}>Whiteboard</Text>
        <View style={[s.statusIndicator, isConnected ? s.statusConnected : s.statusDisconnected]}>
          <View style={[s.statusDot, isConnected ? s.statusDotConnected : s.statusDotDisconnected]} />
          <Text style={s.statusText}>
            {isConnected ? 'Connected' : 'Connecting...'}
          </Text>
        </View>
      </View>

      {/* Your color indicator - below top bar */}
      {myColor && (
        <View style={[s.myColorIndicator, { top: Platform.OS === 'ios' ? 90 : 60, right: 16 }]}>
          <View style={[s.myColorDot, { backgroundColor: myColor }]} />
          <Text style={s.myColorText}>{myColorName} {myEmoji}</Text>
        </View>
      )}

      <View style={s.canvasContainer}>
        <WebView
          ref={webviewRef}
          style={s.webview}
          source={{ html }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          mixedContentMode="always"
          scrollEnabled={false}
          nestedScrollEnabled={true}
          androidLayerType="hardware"
          onMessage={handleWebViewMessage}
          originWhitelist={["*"]}
          scalesPageToFit={false}
          allowUniversalAccessFromFileURLs={true}
          thirdPartyCookiesEnabled={true}
          overScrollMode="never"
          bounces={false}
        />
      </View>

      {/* Bottom Toolbar */}
      <View style={s.toolbar}>
        {/* Color row */}
        <View style={s.colorRow}>
          {colors.map((color, index) => (
            <TouchableOpacity
              key={color.value}
              style={[
                s.colorBtn,
                (myColor ? myColor === color.value : currentColor === color.value) && s.colorBtnActive
              ]}
              onPress={() => {
                setCurrentColor(color.value);
                setCurrentColorName(color.name);
                setCurrentTool('pen');
              }}
            >
              <View style={[s.colorIndicator, { backgroundColor: color.value }]} />
            </TouchableOpacity>
          ))}
        </View>

        {/* Brush size row — only when pen active */}
        {currentTool === 'pen' && (
          <View style={s.brushRow}>
            <Text style={s.brushLabel}>Size:</Text>
            {(['small', 'medium', 'large'] as const).map(sz => (
              <TouchableOpacity key={sz} onPress={() => setBrushSize(sz)} style={[s.brushBtn, brushSize === sz && s.brushBtnActive]}>
                <View style={[s.brushDot, { width: sz === 'small' ? 4 : sz === 'medium' ? 8 : 14, height: sz === 'small' ? 4 : sz === 'medium' ? 8 : 14 }]} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Tool buttons — scrollable */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.toolRow}>
          <TouchableOpacity
            style={[s.toolBtn, currentTool === 'pen' && s.toolBtnActive]}
            onPress={() => setCurrentTool('pen')}
          >
            <Feather name="pen-tool" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Pen</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[s.toolBtn, currentTool === 'eraser' && s.toolBtnActive]}
            onPress={() => setCurrentTool('eraser')}
          >
            <Feather name="scissors" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Erase</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={s.toolBtn}
            onPress={() => {
              setCurrentTool('text');
              webviewRef.current?.postMessage(JSON.stringify({ type: 'ADD_TEXT' }));
            }}
          >
            <Feather name="type" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Text</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={s.toolBtn}
            onPress={() => {
              setCurrentTool('shape');
              webviewRef.current?.postMessage(JSON.stringify({ type: 'ADD_SHAPE' }));
            }}
          >
            <Feather name="square" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Shape</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={s.toolBtn}
            onPress={() => {
              setCurrentTool('sticky');
              webviewRef.current?.postMessage(JSON.stringify({ type: 'ADD_STICKY_NOTE' }));
            }}
          >
            <Feather name="file-text" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Note</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.toolBtn, currentTool === 'pan' && s.toolBtnActive]}
            onPress={() => setCurrentTool('pan')}
          >
            <Feather name="move" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Pan</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.toolBtn}
            onPress={pickImage}
          >
            <Feather name="image" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Image</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[s.toolBtn, s.clearBtn]} onPress={handleClear}>
            <Feather name="trash-2" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Clear</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[s.toolBtn, s.inviteBtn]} onPress={() => setShowInvite(true)}>
            <Feather name="user-plus" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Invite</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[s.toolBtn, s.endSessionBtn]} onPress={handleEndSession}>
            <Feather name="x-circle" size={18} color="#fff" />
            <Text style={s.toolBtnText}>End</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Invite Modal */}
      <Modal visible={showInvite} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} onPress={() => { setShowInvite(false); setSelectedUsers([]); }} activeOpacity={1}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Invite to Whiteboard</Text>
              <TouchableOpacity onPress={() => { setShowInvite(false); setSelectedUsers([]); }}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1, marginTop: 10 }}>
              {participants.length === 0 ? (
                <Text style={{ color: '#94a3b8', textAlign: 'center', marginTop: 20 }}>No other participants to invite.</Text>
              ) : (
                participants.map((p, i) => (
                  <TouchableOpacity 
                    key={p.userId || i}
                    style={[s.userRow, selectedUsers.includes(p.userId) && s.userRowSelected]}
                    onPress={() => {
                      if (selectedUsers.includes(p.userId)) {
                        setSelectedUsers(prev => prev.filter(id => id !== p.userId));
                      } else {
                        setSelectedUsers(prev => [...prev, p.userId]);
                      }
                    }}
                  >
                    <Text style={s.userName}>{p.displayName || p.name || p.user?.name || 'Participant'}</Text>
                    {selectedUsers.includes(p.userId) && <Feather name="check-circle" size={20} color="#10b981" />}
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
            <TouchableOpacity 
              style={[s.sendBtn, selectedUsers.length === 0 && { opacity: 0.5 }]}
              disabled={selectedUsers.length === 0}
              onPress={handleSendInvites}
            >
              <Text style={s.sendBtnText}>Send Invites</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    backgroundColor: '#ffffff',
    position: 'relative'
  },
  // Fixed top bar with title and connection status
  topBar: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 44 : 20,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  title: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  statusConnected: {
    backgroundColor: 'rgba(16, 185, 129, 0.9)',
  },
  statusDisconnected: {
    backgroundColor: 'rgba(239, 68, 68, 0.9)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusDotConnected: {
    backgroundColor: '#10b981',
  },
  statusDotDisconnected: {
    backgroundColor: '#ef4444',
  },
  statusText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  myColorIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  myColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  myColorText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  
  // Bottom toolbar - compact
  toolbar: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 30 : 20,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 12,
    zIndex: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  colorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 10,
    gap: 6,
  },
  colorBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  colorBtnActive: {
    borderColor: '#fff',
    transform: [{ scale: 1.2 }],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 6,
  },
  colorIndicator: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  toolRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
    paddingRight: 8,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  toolBtnActive: {
    backgroundColor: '#3b82f6',
  },
  clearBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
  },
  inviteBtn: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  endSessionBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
  },
  brushRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  brushLabel: { color: '#94a3b8', fontSize: 11, fontWeight: '600' },
  brushBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  brushBtnActive: { backgroundColor: '#3b82f6' },
  brushDot: { borderRadius: 50, backgroundColor: '#fff' },
  toolBtnText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  
  canvasContainer: {
    flex: 1,
    width: '100%',
  },
  webview: {
    flex: 1,
    width: '100%',
    backgroundColor: '#ffffff',
  },
  
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end'
  },
  modalContent: {
    backgroundColor: '#0f172a',
    maxHeight: '70%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16
  },
  modalTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold'
  },
  userRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#1e293b',
    borderRadius: 10,
    marginBottom: 8
  },
  userRowSelected: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderWidth: 1,
    borderColor: '#3b82f6'
  },
  userName: {
    color: '#fff',
    fontSize: 15,
  },
  sendBtn: {
    backgroundColor: '#10b981',
    padding: 14,
    borderRadius: 12,
    marginTop: 16
  },
  sendBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    textAlign: 'center',
    fontSize: 15
  }
});

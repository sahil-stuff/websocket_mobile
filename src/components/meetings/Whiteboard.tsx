import React, { useRef, useState, useEffect, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, Modal, ScrollView, Platform, Image, Switch } from 'react-native';
import { WebView } from 'react-native-webview';
import { Feather } from '@expo/vector-icons';
import { socketClient } from '../../core/socket/socketClient';
import { useSelector } from 'react-redux';
import { RootState } from '../../store';
import * as ImagePicker from 'expo-image-picker';
import { getFabricWhiteboardHtml } from './WhiteboardFabricHtml';
import { useToast } from '../../context/ToastContext';
import { getSocketServerUrl } from '../../core/api/endpoints';

const resolveAvatar = (path?: string | null): string | undefined => {
  if (!path) return undefined;
  if (path.startsWith('http')) return path;
  const serverUrl = getSocketServerUrl();
  return `${serverUrl}/${path.startsWith('/') ? path.slice(1) : path}`;
};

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
  isHost = false,
  isModerator = false,
  displayAlias,
  isAnonymous = false,
  allowAnonymousWhiteboard = false,
  onAllowAnonymousChange,
  onSessionEnded 
}: { 
  meetingId: string, 
  participants?: any[],
  isHost?: boolean,
  isModerator?: boolean,
  displayAlias?: string,
  isAnonymous?: boolean,
  allowAnonymousWhiteboard?: boolean,
  onAllowAnonymousChange?: (val: boolean) => void,
  onSessionEnded?: () => void
}) {
  const webviewRef = useRef<WebView>(null);
  const { showSuccess, showInfo, showError } = useToast();
  const [showInvite, setShowInvite] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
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

  // Permission settings
  const [globalMode, setGlobalMode] = useState<'all' | 'restricted'>('all');
  const [restrictedUserIds, setRestrictedUserIds] = useState<string[]>([]);
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>([]);
  const [allowAnonymous, setAllowAnonymous] = useState<boolean>(allowAnonymousWhiteboard);
  const [latestDrawer, setLatestDrawer] = useState<{ userId: string; label: string } | null>(null);
  const [activeDrawers, setActiveDrawers] = useState<Record<string, string>>({});

  const userIdRef = useRef<string>(`${Date.now()}-${Math.random().toString(36).substr(2, 9)}`);
  const authUser = useSelector((state: RootState) => state.auth.user);

  // Computed permission status for current user
  const canModerate = isHost || isModerator;
  const currentUserId = authUser?._id || userIdRef.current;
  const effectiveUserName = (displayAlias && displayAlias.trim()) || authUser?.name || authUser?.handle || 'User';
  const isUserRestricted = restrictedUserIds.includes(currentUserId);
  const isUserAllowed = allowedUserIds.includes(currentUserId);
  const myCanDraw = canModerate || (globalMode === 'all' ? !isUserRestricted : isUserAllowed);

  useEffect(() => {
    setAllowAnonymous(allowAnonymousWhiteboard);
  }, [allowAnonymousWhiteboard]);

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

    // Join whiteboard room with userName / displayAlias
    socket.emit('whiteboard:join', {
      meetingId,
      userId: currentUserId,
      userName: effectiveUserName,
      displayAlias: effectiveUserName,
      isAnonymous: Boolean(isAnonymous),
    });

    const handleWhiteboardJoined = (data: any) => {
      if (data.assignedColor) {
        setMyColor(data.assignedColor.color);
        setMyColorName(data.assignedColor.colorName);
        setMyEmoji(data.assignedColor.emoji);
        setCurrentColor(data.assignedColor.color);
        setCurrentColorName(data.assignedColor.colorName);
      }
      if (data.permissions) {
        setGlobalMode(data.permissions.globalMode || 'all');
        setRestrictedUserIds(data.permissions.restrictedUserIds || []);
        setAllowedUserIds(data.permissions.allowedUserIds || []);
      }
    };

    const handleUserJoined = (data: { userId: string; userName: string; displayAlias?: string; color: string; colorName: string; emoji: string }) => {
      if (data.userId === currentUserId) {
        setMyColor(data.color);
        setMyColorName(data.colorName);
        setMyEmoji(data.emoji);
        setCurrentColor(data.color);
        setCurrentColorName(data.colorName);
        return;
      }
      const label = data.displayAlias || data.userName || 'Participant';
      setActiveDrawers(prev => ({ ...prev, [data.userId]: label }));
      console.log('[Whiteboard] User joined:', data);
    };

    const handleUserLeft = (data: { userId: string }) => {
      setActiveDrawers(prev => {
        const next = { ...prev };
        delete next[data.userId];
        return next;
      });
      console.log('[Whiteboard] User left:', data);
    };

    const handleRemoteDraw = (data: { userId: string; userName?: string; displayAlias?: string; action: string; data: any; timestamp: string }) => {
      if (data.userId === currentUserId) return;
      const drawerLabel = data.displayAlias || data.userName || data.data?.displayAlias || data.data?.userName || 'Participant';
      setLatestDrawer({ userId: data.userId, label: drawerLabel });
      setActiveDrawers(prev => ({ ...prev, [data.userId]: drawerLabel }));
      console.log('[Whiteboard] Received remote draw:', data);
      webviewRef.current?.postMessage(JSON.stringify({
        type: 'REMOTE_DRAW',
        action: data.action,
        data: {
          ...data.data,
          userId: data.userId,
          userName: data.userName || data.data?.userName,
          displayAlias: drawerLabel,
        },
      }));
    };

    const handleRemoteModify = (data: { userId: string; userName?: string; displayAlias?: string; objectId: string; changes: any }) => {
      if (data.userId === currentUserId) return;
      const drawerLabel = data.displayAlias || data.userName || data.changes?.displayAlias || data.changes?.userName || 'Participant';
      setLatestDrawer({ userId: data.userId, label: drawerLabel });
      setActiveDrawers(prev => ({ ...prev, [data.userId]: drawerLabel }));
      webviewRef.current?.postMessage(JSON.stringify({
        type: 'REMOTE_MODIFY',
        objectId: data.objectId,
        changes: data.changes,
      }));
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

    const handleRemoteTicTacToeWin = (data: { winner: string; winType: string; gridId?: string }) => {
      console.log('[Whiteboard] Remote Tic-Tac-Toe win:', data);
      showSuccess(`🏆 Tic-Tac-Toe Winner: ${data.winner} (${data.winType})!`);
    };

    const handlePermissionsUpdated = (data: { globalMode: 'all' | 'restricted'; restrictedUserIds: string[]; allowedUserIds: string[]; allowAnonymousWhiteboard?: boolean }) => {
      console.log('[Whiteboard] Permissions updated:', data);
      setGlobalMode(data.globalMode || 'all');
      setRestrictedUserIds(data.restrictedUserIds || []);
      setAllowedUserIds(data.allowedUserIds || []);
      if (typeof data.allowAnonymousWhiteboard === 'boolean') {
        setAllowAnonymous(data.allowAnonymousWhiteboard);
        onAllowAnonymousChange?.(data.allowAnonymousWhiteboard);
      }
      if (!canModerate) {
        if (data.globalMode === 'restricted') {
          showInfo('Whiteboard drawing mode set to Restricted by host.');
        } else {
          showInfo('Whiteboard drawing open to all members.');
        }
      }
    };

    const handleWhiteboardError = (data: any) => {
      const msg = data?.message || data?.error || (typeof data === 'string' ? data : 'Whiteboard permission error');
      showError(msg);
    };

    const handleConnect = () => setIsConnected(true);
    const handleDisconnect = () => setIsConnected(false);

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('whiteboard:joined', handleWhiteboardJoined);
    socket.on('whiteboard:user-joined', handleUserJoined);
    socket.on('whiteboard:user-left', handleUserLeft);
    socket.on('whiteboard:remote-draw', handleRemoteDraw);
    socket.on('whiteboard:remote-modify', handleRemoteModify);
    socket.on('whiteboard:remote-clear', handleRemoteClear);
    socket.on('whiteboard:session-ended', handleSessionEnded);
    socket.on('whiteboard:permissions-updated', handlePermissionsUpdated);
    socket.on('whiteboard:remote-tictactoe-win', handleRemoteTicTacToeWin);
    socket.on('tictactoe:winner-announced', handleRemoteTicTacToeWin);
    socket.on('whiteboard:error', handleWhiteboardError);

    if (socket.connected) {
      setIsConnected(true);
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('whiteboard:joined', handleWhiteboardJoined);
      socket.off('whiteboard:user-joined', handleUserJoined);
      socket.off('whiteboard:user-left', handleUserLeft);
      socket.off('whiteboard:remote-draw', handleRemoteDraw);
      socket.off('whiteboard:remote-modify', handleRemoteModify);
      socket.off('whiteboard:remote-clear', handleRemoteClear);
      socket.off('whiteboard:session-ended', handleSessionEnded);
      socket.off('whiteboard:permissions-updated', handlePermissionsUpdated);
      socket.off('whiteboard:remote-tictactoe-win', handleRemoteTicTacToeWin);
      socket.off('tictactoe:winner-announced', handleRemoteTicTacToeWin);
      socket.off('whiteboard:error', handleWhiteboardError);
      socket.emit('whiteboard:leave', { meetingId, userId: currentUserId, userName: effectiveUserName });
      setIsConnected(false);
    };
  }, [meetingId, authUser, canModerate, currentUserId, effectiveUserName, onSessionEnded]);

  const handleWebViewMessage = useCallback((event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      console.log('[Whiteboard RN] Received message:', data.type);
      const socket = socketClient.getSocket();
      if (!socket || !socket.connected) return;

      if (data.type === 'FABRIC_EVENT') {
        if (data.event === 'draw') {
          setLatestDrawer({ userId: currentUserId, label: effectiveUserName });
          setActiveDrawers(prev => ({ ...prev, [currentUserId]: effectiveUserName }));
          socket.emit('whiteboard:draw', {
            meetingId,
            action: 'add',
            userId: currentUserId,
            userName: effectiveUserName,
            displayAlias: effectiveUserName,
            data: {
              ...data.data,
              userId: currentUserId,
              userName: effectiveUserName,
              displayAlias: effectiveUserName,
            },
          });
        } else if (data.event === 'modify') {
          socket.emit('whiteboard:modify', {
            meetingId,
            objectId: data.objectId,
            userId: currentUserId,
            userName: effectiveUserName,
            displayAlias: effectiveUserName,
            changes: data.changes,
          });
        }
      } else if (data.type === 'TICTACTOE_WIN') {
        showSuccess(`🏆 Tic-Tac-Toe Winner! ${data.winner} won via ${data.winType}`);
        socket.emit('tictactoe:broadcast-winner', {
          meetingId,
          winner: data.winner,
          winType: data.winType,
          gridId: 'gridless-game'
        });
        socket.emit('whiteboard:tictactoe-win', {
          meetingId,
          winner: data.winner,
          winType: data.winType,
        });
      }
    } catch (e) {
      console.error('[Whiteboard] Error parsing WebView message:', e);
    }
  }, [meetingId, currentUserId, effectiveUserName]);

  // Send current tool/color/read-only status to WebView when changed
  useEffect(() => {
    const colorToUse = myColor || currentColor;
    const brushSizeMap = { small: 2, medium: 5, large: 12 };
    webviewRef.current?.postMessage(JSON.stringify({
      type: 'SET_TOOL',
      tool: currentTool,
      color: colorToUse,
      brushWidth: brushSizeMap[brushSize],
    }));
    webviewRef.current?.postMessage(JSON.stringify({
      type: 'SET_READ_ONLY',
      isReadOnly: !myCanDraw,
    }));
  }, [currentTool, currentColor, myColor, brushSize, myCanDraw]);

  // Host / Co-host permission toggle logic
  const handleToggleAllowAnonymous = (val: boolean) => {
    setAllowAnonymous(val);
    onAllowAnonymousChange?.(val);
    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:permissions-update', {
        meetingId,
        globalMode,
        restrictedUserIds,
        allowedUserIds,
        allowAnonymousWhiteboard: val,
      });
    }
  };

  const handleToggleGlobalMode = (mode: 'all' | 'restricted') => {
    setGlobalMode(mode);
    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:permissions-update', {
        meetingId,
        globalMode: mode,
        restrictedUserIds,
        allowedUserIds,
        allowAnonymousWhiteboard: allowAnonymous,
      });
    }
  };

  const handleToggleUserPermission = (targetUserId: string) => {
    let newRestricted = [...restrictedUserIds];
    let newAllowed = [...allowedUserIds];

    if (globalMode === 'all') {
      if (newRestricted.includes(targetUserId)) {
        newRestricted = newRestricted.filter(id => id !== targetUserId);
      } else {
        newRestricted.push(targetUserId);
      }
    } else {
      if (newAllowed.includes(targetUserId)) {
        newAllowed = newAllowed.filter(id => id !== targetUserId);
      } else {
        newAllowed.push(targetUserId);
      }
    }

    setRestrictedUserIds(newRestricted);
    setAllowedUserIds(newAllowed);

    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:permissions-update', {
        meetingId,
        globalMode,
        restrictedUserIds: newRestricted,
        allowedUserIds: newAllowed
      });
    }
  };

  // Clear the whiteboard (moderators only, instant WebView clear)
  const handleClear = useCallback(() => {
    if (!canModerate) {
      showError('Only moderators or the host can clear the whiteboard.');
      return;
    }
    setStrokes([]);
    webviewRef.current?.postMessage(JSON.stringify({ type: 'CLEAR' }));

    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:clear', { meetingId });
    }
  }, [meetingId, canModerate, showError]);

  // Send invites (uses voice channel handler API)
  const handleSendInvites = useCallback(() => {
    if (selectedUsers.length === 0) return;

    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:invite', {
        meetingId,
        invitedUsers: selectedUsers,
        allowAnonymousWhiteboard: allowAnonymous,
      });
    }
    showSuccess('Invitations sent!');
    setShowInvite(false);
    setSelectedUsers([]);
  }, [meetingId, selectedUsers, allowAnonymous]);

  // End session (host only)
  const handleEndSession = useCallback(() => {
    const socket = socketClient.getSocket();
    if (socket && socket.connected) {
      socket.emit('whiteboard:end-session', { meetingId });
    }
  }, [meetingId, currentUserId, effectiveUserName]);

  // Image Picker
  const pickImage = async () => {
    if (!myCanDraw) {
      showInfo('Drawing is restricted by the host.');
      return;
    }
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

      {/* View-Only Mode Banner */}
      {!myCanDraw && (
        <View style={[s.readOnlyBanner, { top: Platform.OS === 'ios' ? 90 : 60, left: 16 }]}>
          <Feather name="eye" size={14} color="#f59e0b" />
          <Text style={s.readOnlyText}>View-Only (Drawing Restricted)</Text>
        </View>
      )}

      {(latestDrawer || Object.keys(activeDrawers).length > 0) && (
        <View style={[s.attributionBanner, { top: Platform.OS === 'ios' ? 124 : 94, left: 16 }]}>
          <Feather name="edit-2" size={12} color="#93c5fd" />
          <Text style={s.attributionText} numberOfLines={1}>
            {latestDrawer ? `Latest: ${latestDrawer.label}` : ''}
            {latestDrawer && Object.keys(activeDrawers).length > 0 ? '  •  ' : ''}
            {Object.keys(activeDrawers).length > 0
              ? `Active: ${Object.values(activeDrawers).slice(0, 3).join(', ')}`
              : ''}
          </Text>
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
        {myCanDraw && (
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
        )}

        {/* Brush size row — only when pen active */}
        {myCanDraw && currentTool === 'pen' && (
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
            style={[s.toolBtn, currentTool === 'pen' && s.toolBtnActive, !myCanDraw && s.toolBtnDisabled]}
            onPress={() => {
              if (!myCanDraw) { showInfo('Drawing is restricted by host.'); return; }
              setCurrentTool('pen');
            }}
          >
            <Feather name="pen-tool" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Pen</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[s.toolBtn, currentTool === 'eraser' && s.toolBtnActive, !myCanDraw && s.toolBtnDisabled]}
            onPress={() => {
              if (!myCanDraw) { showInfo('Drawing is restricted by host.'); return; }
              setCurrentTool('eraser');
            }}
          >
            <Feather name="scissors" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Erase</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[s.toolBtn, !myCanDraw && s.toolBtnDisabled]}
            onPress={() => {
              if (!myCanDraw) { showInfo('Drawing is restricted by host.'); return; }
              setCurrentTool('text');
              webviewRef.current?.postMessage(JSON.stringify({ type: 'ADD_TEXT' }));
            }}
          >
            <Feather name="type" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Text</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[s.toolBtn, !myCanDraw && s.toolBtnDisabled]}
            onPress={() => {
              if (!myCanDraw) { showInfo('Drawing is restricted by host.'); return; }
              setCurrentTool('shape');
              webviewRef.current?.postMessage(JSON.stringify({ type: 'ADD_SHAPE' }));
            }}
          >
            <Feather name="square" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Shape</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[s.toolBtn, !myCanDraw && s.toolBtnDisabled]}
            onPress={() => {
              if (!myCanDraw) { showInfo('Drawing is restricted by host.'); return; }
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
            style={[s.toolBtn, !myCanDraw && s.toolBtnDisabled]}
            onPress={pickImage}
          >
            <Feather name="image" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Image</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[s.toolBtn, s.clearBtn, !canModerate && s.toolBtnDisabled]} onPress={handleClear}>
            <Feather name="trash-2" size={18} color="#fff" />
            <Text style={s.toolBtnText}>Clear</Text>
          </TouchableOpacity>
          
          {canModerate && (
            <TouchableOpacity style={[s.toolBtn, s.permBtn]} onPress={() => setShowPermissionsModal(true)}>
              <Feather name="shield" size={18} color="#fff" />
              <Text style={s.toolBtnText}>Access</Text>
            </TouchableOpacity>
          )}

          {canModerate && (
            <TouchableOpacity style={[s.toolBtn, s.inviteBtn]} onPress={() => setShowInvite(true)}>
              <Feather name="user-plus" size={18} color="#fff" />
              <Text style={s.toolBtnText}>Invite</Text>
            </TouchableOpacity>
          )}
          
          {canModerate && (
            <TouchableOpacity style={[s.toolBtn, s.endSessionBtn]} onPress={handleEndSession}>
              <Feather name="x-circle" size={18} color="#fff" />
              <Text style={s.toolBtnText}>End</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>

      {/* Host Permissions Modal */}
      <Modal visible={showPermissionsModal} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} onPress={() => setShowPermissionsModal(false)} activeOpacity={1}>
          <TouchableOpacity style={s.modalContent} activeOpacity={1}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Whiteboard Permissions</Text>
              <TouchableOpacity onPress={() => setShowPermissionsModal(false)}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            <Text style={{ color: '#94a3b8', fontSize: 13, marginBottom: 12 }}>
              Choose who can draw on the canvas. Restricted users can view all events live but cannot draw.
            </Text>

            {/* Mode selection buttons */}
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
              <TouchableOpacity
                style={[s.modeBtn, globalMode === 'all' && s.modeBtnActive]}
                onPress={() => handleToggleGlobalMode('all')}
              >
                <Feather name="edit-3" size={16} color={globalMode === 'all' ? '#fff' : '#94a3b8'} />
                <Text style={[s.modeBtnText, globalMode === 'all' && { color: '#fff' }]}>Collaborative</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.modeBtn, globalMode === 'restricted' && s.modeBtnActiveRestricted]}
                onPress={() => handleToggleGlobalMode('restricted')}
              >
                <Feather name="lock" size={16} color={globalMode === 'restricted' ? '#fff' : '#94a3b8'} />
                <Text style={[s.modeBtnText, globalMode === 'restricted' && { color: '#fff' }]}>Restricted</Text>
              </TouchableOpacity>
            </View>

            {canModerate && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#1e293b', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, marginBottom: 14 }}>
                <Text style={{ color: '#e2e8f0', fontSize: 13, fontWeight: '600' }}>Allow Anonymous Drawing</Text>
                <Switch
                  value={allowAnonymous}
                  onValueChange={handleToggleAllowAnonymous}
                  trackColor={{ false: '#334155', true: '#3b82f6' }}
                  thumbColor="#fff"
                />
              </View>
            )}

            {/* Individual member list */}
            <Text style={{ color: '#94a3b8', fontSize: 13, fontWeight: 'bold', marginBottom: 8 }}>
              Manage Individual Access:
            </Text>

            <ScrollView style={{ flex: 1 }}>
              {(participants || []).filter(p => {
                const pId = p.userId || p._id || p.id || p.user?._id;
                return pId && pId !== authUser?._id;
              }).map((p, i) => {
                const pId = p.userId || p._id || p.id || p.user?._id;
                const pName = p.displayName || p.name || p.userName || p.user?.name || 'Participant';
                const avatar = resolveAvatar(p.avatarUrl || p.user?.avatar);

                const canDrawThisUser = globalMode === 'all'
                  ? !restrictedUserIds.includes(pId)
                  : allowedUserIds.includes(pId);

                return (
                  <View key={pId || i} style={s.userRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                      {avatar ? (
                        <Image source={{ uri: avatar }} style={{ width: 36, height: 36, borderRadius: 18 }} />
                      ) : (
                        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                          <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold' }}>
                            {(pName[0] || 'P').toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <Text style={s.userName}>{pName}</Text>
                    </View>

                    <TouchableOpacity
                      style={[
                        s.accessBadge,
                        canDrawThisUser ? s.accessBadgeAllowed : s.accessBadgeRestricted
                      ]}
                      onPress={() => handleToggleUserPermission(pId)}
                    >
                      <Feather name={canDrawThisUser ? 'check-circle' : 'slash'} size={14} color="#fff" />
                      <Text style={s.accessBadgeText}>
                        {canDrawThisUser ? 'Can Draw' : 'Restricted'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>

            <TouchableOpacity 
              style={[s.sendBtn, { backgroundColor: '#3b82f6' }]}
              onPress={() => setShowPermissionsModal(false)}
            >
              <Text style={s.sendBtnText}>Done</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Invite Modal */}
      <Modal visible={showInvite} animationType="slide" transparent>
        <TouchableOpacity style={s.modalBg} onPress={() => { setShowInvite(false); setSelectedUsers([]); }} activeOpacity={1}>
          <TouchableOpacity style={s.modalContent} activeOpacity={1}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Invite to Whiteboard</Text>
              <TouchableOpacity onPress={() => { setShowInvite(false); setSelectedUsers([]); }}>
                <Feather name="x" size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            {canModerate && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#1e293b', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, marginBottom: 10 }}>
                <Text style={{ color: '#e2e8f0', fontSize: 13, fontWeight: '600' }}>Allow Anonymous Whiteboard</Text>
                <Switch
                  value={allowAnonymous}
                  onValueChange={handleToggleAllowAnonymous}
                  trackColor={{ false: '#334155', true: '#3b82f6' }}
                  thumbColor="#fff"
                />
              </View>
            )}

            {(() => {
              const inviteableParticipants = (participants || []).filter((p) => {
                const pId = p.userId || p._id || p.id || p.user?._id;
                return pId && pId !== authUser?._id;
              });

              return (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 8 }}>
                    <Text style={{ color: '#94a3b8', fontSize: 13 }}>Meeting members ({inviteableParticipants.length}):</Text>
                    {inviteableParticipants.length > 0 && (
                      <TouchableOpacity
                        onPress={() => {
                          if (selectedUsers.length === inviteableParticipants.length) {
                            setSelectedUsers([]);
                          } else {
                            const allIds = inviteableParticipants.map(p => p.userId || p._id || p.id || p.user?._id);
                            setSelectedUsers(allIds);
                          }
                        }}
                      >
                        <Text style={{ color: '#3b82f6', fontSize: 13, fontWeight: 'bold' }}>
                          {selectedUsers.length === inviteableParticipants.length ? 'Deselect All' : 'Select All'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <ScrollView style={{ flex: 1, marginTop: 4 }}>
                    {inviteableParticipants.length === 0 ? (
                      <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 30, gap: 8 }}>
                        <Feather name="users" size={36} color="#64748b" />
                        <Text style={{ color: '#94a3b8', textAlign: 'center', fontSize: 14 }}>No other participants in meeting to invite.</Text>
                      </View>
                    ) : (
                      inviteableParticipants.map((p, i) => {
                        const pId = p.userId || p._id || p.id || p.user?._id;
                        const pName = p.displayName || p.name || p.userName || p.user?.name || p.user?.handle || 'Participant';
                        const avatar = resolveAvatar(p.avatarUrl || p.user?.avatar);
                        const isSelected = selectedUsers.includes(pId);

                        return (
                          <TouchableOpacity 
                            key={pId || i}
                            style={[s.userRow, isSelected && s.userRowSelected]}
                            onPress={() => {
                              if (isSelected) {
                                setSelectedUsers(prev => prev.filter(id => id !== pId));
                              } else {
                                setSelectedUsers(prev => [...prev, pId]);
                              }
                            }}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                              {avatar ? (
                                <Image source={{ uri: avatar }} style={{ width: 36, height: 36, borderRadius: 18 }} />
                              ) : (
                                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#3b82f6', justifyContent: 'center', alignItems: 'center' }}>
                                  <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold' }}>
                                    {(pName[0] || 'P').toUpperCase()}
                                  </Text>
                                </View>
                              )}
                              <Text style={s.userName}>{pName}</Text>
                            </View>
                            {isSelected && <Feather name="check-circle" size={20} color="#10b981" />}
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </ScrollView>
                </>
              );
            })()}

            <TouchableOpacity 
              style={[s.sendBtn, selectedUsers.length === 0 && { opacity: 0.5 }]}
              disabled={selectedUsers.length === 0}
              onPress={handleSendInvites}
            >
              <Text style={s.sendBtnText}>Send Invites ({selectedUsers.length})</Text>
            </TouchableOpacity>
          </TouchableOpacity>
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
  readOnlyBanner: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    zIndex: 10,
  },
  readOnlyText: {
    color: '#f59e0b',
    fontSize: 11,
    fontWeight: '600',
  },
  attributionBanner: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    maxWidth: '72%',
    zIndex: 10,
  },
  attributionText: {
    color: '#e2e8f0',
    fontSize: 11,
    fontWeight: '500',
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
  toolBtnDisabled: {
    opacity: 0.4,
  },
  clearBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
  },
  permBtn: {
    backgroundColor: 'rgba(168, 85, 247, 0.2)',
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
    height: 440,
    minHeight: 380,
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
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  modeBtnActive: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  modeBtnActiveRestricted: {
    backgroundColor: '#ef4444',
    borderColor: '#ef4444',
  },
  modeBtnText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: 'bold',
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
  accessBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  accessBadgeAllowed: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 1,
    borderColor: '#10b981',
  },
  accessBadgeRestricted: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 1,
    borderColor: '#ef4444',
  },
  accessBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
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

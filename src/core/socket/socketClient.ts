import { io, Socket } from 'socket.io-client';
import { SOCKET_SERVER_URL, getSocketServerUrl, rotateToNextCandidateUrl, probeAndSelectActiveEndpoint, isNgrokUrl } from '../api/endpoints';

interface QueuedMessage {
  event: string;
  data: unknown;
  timestamp: number;
}

class SocketClient {
  private socket: Socket | null = null;
  private token: string | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private messageQueue: QueuedMessage[] = [];
  private readonly QUEUE_TIMEOUT_MS = 5000;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private appStateSubscription: { remove?: () => void } | null = null;
  private socketChangeListeners = new Set<(socket: Socket | null) => void | (() => void)>();
  private socketChangeCleanups = new Map<(socket: Socket | null) => void | (() => void), () => void>();

  private runCleanupForListener(listener: (socket: Socket | null) => void | (() => void)): void {
    const cleanup = this.socketChangeCleanups.get(listener);
    if (cleanup) {
      this.socketChangeCleanups.delete(listener);
      try {
        cleanup();
      } catch (err) {
        console.warn('[SocketClient] onSocketChange cleanup error:', err);
      }
    }
  }

  private invokeSocketChangeListener(
    listener: (socket: Socket | null) => void | (() => void),
    socket: Socket | null
  ): void {
    this.runCleanupForListener(listener);
    try {
      const cleanup = listener(socket);
      if (typeof cleanup === 'function') {
        this.socketChangeCleanups.set(listener, cleanup);
      }
    } catch (err) {
      console.warn('[SocketClient] onSocketChange listener error:', err);
    }
  }

  public onSocketChange(listener: (socket: Socket | null) => void | (() => void)): () => void {
    this.socketChangeListeners.add(listener);
    if (this.socket) {
      this.invokeSocketChangeListener(listener, this.socket);
    }
    return () => {
      this.runCleanupForListener(listener);
      this.socketChangeListeners.delete(listener);
    };
  }

  private notifySocketChange(socket: Socket | null): void {
    Array.from(this.socketChangeListeners).forEach((listener) => {
      this.invokeSocketChangeListener(listener, socket);
    });
  }

  public connect(token: string): Socket {
    if (this.socket && this.token === token && this.socket.connected) {
      return this.socket;
    }

    if (this.socket) {
      this.socket.disconnect();
    }

    this.token = token;
    const socketUrl = getSocketServerUrl();
    console.log('[SocketClient] Connecting to Socket.io server:', socketUrl);

    this.socket = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
      ...(isNgrokUrl(socketUrl)
        ? { extraHeaders: { 'ngrok-skip-browser-warning': 'true' } }
        : {}),
    });

    this.ensureAppStateListener();

    this.socket.on('connect', () => {
      console.log('[SocketClient] Connected successfully. ID:', this.socket?.id);
      if (this.socket) {
        try {
          const { bindSocketListeners } = require('./socketEventBus');
          bindSocketListeners(this.socket);
        } catch (e) {
          console.warn('[SocketClient] Could not bind socket listeners on connect:', e);
        }
        this.socket.emit('call:check-pending');
      }
      this.startHeartbeat();
      this.processQueue();
    });

    this.socket.on('disconnect', (reason) => {
      console.warn('[SocketClient] Disconnected. Reason:', reason);
      this.stopHeartbeat();
    });

    this.socket.on('connect_error', (error) => {
      console.error('[SocketClient] Connection error:', error.message);
      if (this.token && (!this.socket || !this.socket.connected)) {
        if (!this.reconnectTimer) {
          this.reconnectTimer = setTimeout(async () => {
            this.reconnectTimer = null;
            if (this.token && (!this.socket || !this.socket.connected)) {
              await probeAndSelectActiveEndpoint();
              const nextUrl = rotateToNextCandidateUrl();
              console.log('[SocketClient] Reconnecting socket to candidate URL:', nextUrl);
              this.connect(this.token!);
            }
          }, 1500);
        }
      }
    });

    this.notifySocketChange(this.socket);
    return this.socket;
  }

  public getSocket(): Socket | null {
    return this.socket;
  }

  public isConnected(): boolean {
    return !!(this.socket && this.socket.connected);
  }

  private ensureAppStateListener(): void {
    if (this.appStateSubscription) return;
    try {
      const { AppState } = require('react-native');
      if (AppState && typeof AppState.addEventListener === 'function') {
        this.appStateSubscription = AppState.addEventListener('change', (nextState: string) => {
          if (nextState === 'active' && this.token && (!this.socket || !this.socket.connected)) {
            console.log('[SocketClient] App became active with disconnected socket, reconnecting...');
            if (this.socket) {
              this.socket.connect();
            } else {
              this.connect(this.token);
            }
          }
        });
      }
    } catch {
      // Non-RN test environment
    }
  }

  public disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.stopHeartbeat();
      this.socket.disconnect();
      this.socket = null;
      this.token = null;
      this.messageQueue = [];
      this.notifySocketChange(null);
      console.log('[SocketClient] Socket disconnected and cleared.');
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    // Emit heartbeat every 30 seconds
    this.heartbeatInterval = setInterval(() => {
      if (this.socket && this.socket.connected) {
        this.socket.emit('presence:heartbeat');
      }
    }, 30000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private processQueue(): void {
    const now = Date.now();
    // Filter out expired messages and emit valid ones
    this.messageQueue = this.messageQueue.filter(msg => {
      if (now - msg.timestamp <= this.QUEUE_TIMEOUT_MS) {
        this.socket?.emit(msg.event, msg.data);
        return false; // Remove from queue since it's sent
      }
      return false; // Remove expired message
    });
  }

  public emit(event: string, data?: unknown): void {
    if (this.socket && this.socket.connected) {
      this.socket.emit(event, data);
    } else {
      console.warn(`[SocketClient] Socket not connected. Queueing event: "${event}".`);
      // Add to offline queue
      this.messageQueue.push({
        event,
        data,
        timestamp: Date.now()
      });
      
      // Clean up old messages in queue immediately so it doesn't grow indefinitely
      const now = Date.now();
      this.messageQueue = this.messageQueue.filter(msg => now - msg.timestamp <= this.QUEUE_TIMEOUT_MS);
    }
  }
}

export const socketClient = new SocketClient();

// Breakout Room Socket Emitters
export const breakoutSocket = {
  createBreakout: (data: any) => 
    socketClient.emit('breakout:create', data),
  
  joinBreakout: (data: any) => 
    socketClient.emit('breakout:join', data),
  
  leaveBreakout: (data: any) => 
    socketClient.emit('breakout:leave', data),
  
  endBreakout: (data: any) => 
    socketClient.emit('breakout:end', data)
};

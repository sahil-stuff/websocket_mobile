import { io, Socket } from 'socket.io-client';
import { SOCKET_SERVER_URL } from '../api/endpoints';

class SocketClient {
  private socket: Socket | null = null;
  private token: string | null = null;

  public connect(token: string): Socket {
    if (this.socket && this.token === token && this.socket.connected) {
      return this.socket;
    }

    if (this.socket) {
      this.socket.disconnect();
    }

    this.token = token;
    console.log('[SocketClient] Connecting to Socket.io server:', SOCKET_SERVER_URL);

    this.socket = io(SOCKET_SERVER_URL, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    this.socket.on('connect', () => {
      console.log('[SocketClient] Connected successfully. ID:', this.socket?.id);
    });

    this.socket.on('disconnect', (reason) => {
      console.warn('[SocketClient] Disconnected. Reason:', reason);
    });

    this.socket.on('connect_error', (error) => {
      console.error('[SocketClient] Connection error:', error.message);
    });

    return this.socket;
  }

  public getSocket(): Socket | null {
    return this.socket;
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.token = null;
      console.log('[SocketClient] Socket disconnected and cleared.');
    }
  }

  public emit(event: string, data?: unknown): void {
    if (this.socket && this.socket.connected) {
      this.socket.emit(event, data);
    } else {
      console.warn(`[SocketClient] Cannot emit "${event}". Socket not connected.`);
    }
  }
}

export const socketClient = new SocketClient();

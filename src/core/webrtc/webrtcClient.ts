class WebRTCClient {
  private peerConnections: Map<string, RTCPeerConnection> = new Map();

  public createPeerConnection(peerId: string, config?: RTCConfiguration): RTCPeerConnection {
    if (this.peerConnections.has(peerId)) {
      return this.peerConnections.get(peerId)!;
    }
    const pc = new RTCPeerConnection(config || {
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    this.peerConnections.set(peerId, pc);
    return pc;
  }

  public getPeerConnection(peerId: string): RTCPeerConnection | undefined {
    return this.peerConnections.get(peerId);
  }

  public closePeerConnection(peerId: string): void {
    const pc = this.peerConnections.get(peerId);
    if (pc) {
      pc.close();
      this.peerConnections.delete(peerId);
    }
  }

  public closeAll(): void {
    this.peerConnections.forEach(pc => pc.close());
    this.peerConnections.clear();
  }
}

export const webRTCClient = new WebRTCClient();

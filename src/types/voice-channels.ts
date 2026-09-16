// Types for voice channels and bookmarks
export interface VoiceChannel {
  id: string;
  name: string;
  description: string;
  hostId: string;
  participantCount: number;
  isPublic: boolean;
  maxParticipants: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVoiceChannelDto {
  name: string;
  description: string;
  maxParticipants: number;
  isPublic: boolean;
}

export interface VoiceChannelBookmark {
  id: string;
  userId: string;
  channelId: string;
  createdAt: string;
  channel: VoiceChannel; // Populated channel data
}
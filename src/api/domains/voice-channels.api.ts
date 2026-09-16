import { axiosClient } from '../../core/api/axiosClient';

export interface VoiceChannelBookmark {
  id: string;
  channelId: string;
  userId: string;
  createdAt: string;
  channel?: any;
}

export const voiceChannelsApi = {
  createVoiceChannelBookmark: (channelId: string) => 
    axiosClient.post<VoiceChannelBookmark>(`/voice-channels/${channelId}/bookmark`, {}).then(r => r.data),
  
  removeVoiceChannelBookmark: (channelId: string) => 
    axiosClient.delete(`/voice-channels/${channelId}/bookmark`).then(r => r.data),
  
  fetchVoiceChannelBookmarks: () => 
    axiosClient.get<VoiceChannelBookmark[]>(`/voice-channels/bookmarks`).then(r => r.data || []),
};
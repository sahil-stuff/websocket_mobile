import { axiosClient } from '../../core/api/axiosClient';

export interface BreakoutRoom {
  id: string;
  meetingId: string;
  name: string;
  hostId?: string;
  participantCount?: number;
  createdAt?: string;
}

export interface CreateBreakoutRoomDto {
  meetingId: string;
  name: string;
  hostId?: string;
}

export interface JoinBreakoutRoomDto {
  meetingId: string;
  breakoutRoomId: string;
  userId?: string;
}

export const meetingsApi = {
  createBreakoutRoom: (data: CreateBreakoutRoomDto) => 
    axiosClient.post<BreakoutRoom>(`/meetings/${data.meetingId}/breakout-rooms`, data).then(r => r.data),
  
  joinBreakoutRoom: (data: JoinBreakoutRoomDto) => 
    axiosClient.post(`/meetings/${data.meetingId}/breakout-rooms/${data.breakoutRoomId}/join`, { userId: data.userId }).then(r => r.data),
  
  leaveBreakoutRoom: (data: { meetingId?: string; breakoutRoomId: string; userId?: string }) => 
    axiosClient.post(`/meetings/${data.meetingId || 'current'}/breakout-rooms/${data.breakoutRoomId}/leave`, { userId: data.userId }).then(r => r.data),
  
  fetchBreakoutRooms: (meetingId: string) => 
    axiosClient.get<BreakoutRoom[]>(`/meetings/${meetingId}/breakout-rooms`).then(r => r.data || []),
  
  endBreakoutRoom: (meetingId: string, breakoutRoomId: string) => 
    axiosClient.delete(`/meetings/${meetingId}/breakout-rooms/${breakoutRoomId}`).then(r => r.data)
};
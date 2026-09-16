// Types for meetings and breakout rooms
export interface BreakoutRoom {
  id: string;
  meetingId: string;
  name: string;
  hostId: string;
  participantCount: number;
  createdAt: string;
}

export interface CreateBreakoutRoomDto {
  meetingId: string;
  name: string;
  hostId: string;
}

export interface JoinBreakoutRoomDto {
  meetingId: string;
  breakoutRoomId: string;
  userId: string;
}

export interface LeaveBreakoutRoomDto {
  breakoutRoomId: string;
  userId: string;
}
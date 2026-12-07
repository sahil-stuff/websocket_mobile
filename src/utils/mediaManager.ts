import { getGoogleDriveToken } from '../services/googleDriveService';
import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';
import * as FileSystem from 'expo-file-system';

export interface ProcessedMediaResult {
  url: string;
  provider: 'google_drive' | 'transient_relay' | 'p2p_local' | 'external_url';
  providerFileId?: string;
  type: 'image' | 'video' | 'audio' | 'document';
  fileName?: string;
  fileSize?: number;
  localPath?: string;
  isTransient?: boolean;
}

/**
 * Prepare local media file for Phase 6C Two-Stage Outbox.
 * Copies file to AppStorage/media/ if needed and returns local metadata without triggering legacy uploads.
 */
export async function prepareLocalMedia(
  fileUri: string,
  mediaTypeOverride?: 'image' | 'video' | 'audio' | 'document'
): Promise<ProcessedMediaResult> {
  const extension = fileUri.split('.').pop()?.toLowerCase() || 'jpg';
  const fileName = `chat_media_${Date.now()}.${extension}`;
  const mediaDir = `${FileSystem.documentDirectory}AppStorage/media/`;
  const localDest = `${mediaDir}${fileName}`;

  let detectedType: 'image' | 'video' | 'audio' | 'document' = mediaTypeOverride || 'image';
  if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(extension)) {
    detectedType = 'video';
  } else if (['mp3', 'm4a', 'wav', 'aac', 'ogg'].includes(extension)) {
    detectedType = 'audio';
  } else if (['pdf', 'doc', 'docx', 'txt', 'zip'].includes(extension)) {
    detectedType = 'document';
  }

  try {
    const dirInfo = await FileSystem.getInfoAsync(mediaDir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(mediaDir, { intermediates: true });
    }

    const fileInfo = await FileSystem.getInfoAsync(localDest);
    if (!fileInfo.exists && fileUri !== localDest) {
      await FileSystem.copyAsync({ from: fileUri, to: localDest });
    }

    const finalInfo = await FileSystem.getInfoAsync(localDest);
    return {
      url: localDest,
      provider: 'p2p_local',
      type: detectedType,
      fileName,
      fileSize: finalInfo.exists ? (finalInfo as any).size : 0,
      localPath: localDest,
    };
  } catch (copyErr) {
    console.warn('[MediaManager] Local copy note:', copyErr);
    return {
      url: fileUri,
      provider: 'p2p_local',
      type: detectedType,
      fileName,
      localPath: fileUri,
    };
  }
}

/**
 * Universal Media Upload & Routing Engine.
 * Re-exported to preserve backwards compatibility for uploadMedia API.
 */
export async function processAndRouteMedia(
  fileUri: string,
  mediaTypeOverride?: 'image' | 'video' | 'audio'
): Promise<ProcessedMediaResult> {
  const extension = fileUri.split('.').pop()?.toLowerCase() || '';

  let detectedType: 'image' | 'video' | 'audio' | 'document' = mediaTypeOverride || 'image';
  if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(extension)) {
    detectedType = 'video';
  } else if (['mp3', 'm4a', 'wav', 'aac', 'ogg'].includes(extension)) {
    detectedType = 'audio';
  } else if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extension)) {
    detectedType = 'image';
  }

  // Fallback: Post via Upload endpoint (Cloudinary / Free CDN handling)
  try {
    const formData = new FormData();
    const fileName = fileUri.split('/').pop() || `upload_${Date.now()}.${extension || 'jpg'}`;
    const fileType = detectedType === 'video' ? `video/${extension || 'mp4'}` : `image/${extension || 'jpeg'}`;

    formData.append('file', {
      uri: fileUri,
      name: fileName,
      type: fileType,
    } as any);

    const res = await axiosClient.post(ENDPOINTS.UPLOAD, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });

    const responseData = res.data?.data || res.data;
    const uploadedUrl = responseData?.url || responseData?.fileUrl || responseData?.filePath || (typeof responseData === 'string' ? responseData : null);

    if (!uploadedUrl || typeof uploadedUrl !== 'string' || uploadedUrl.startsWith('file://')) {
      throw new Error('Server returned invalid uploaded media URL');
    }

    return {
      url: uploadedUrl,
      provider: 'transient_relay',
      type: detectedType,
      fileName,
    };
  } catch (uploadErr: any) {
    console.error('[MediaManager] Upload error:', uploadErr?.response?.data || uploadErr.message);
    throw new Error(uploadErr?.response?.data?.message || uploadErr.message || 'Failed to upload media file to server');
  }
}

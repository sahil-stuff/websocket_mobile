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

const MEDIA_EXTENSION_BY_TYPE: Record<'image' | 'video' | 'audio' | 'document', string> = {
  image: 'jpg',
  video: 'mp4',
  audio: 'm4a',
  document: 'pdf',
};

function extractFileExtension(fileUri: string): string {
  const cleanUri = fileUri.split('?')[0].split('#')[0];
  const lastSegment = cleanUri.split('/').pop() || '';
  const dotIndex = lastSegment.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === lastSegment.length - 1) {
    return '';
  }
  const ext = lastSegment.slice(dotIndex + 1).toLowerCase();
  return /^[a-z0-9]+$/i.test(ext) ? ext : '';
}

function normalizeMediaMimeType(
  detectedType: 'image' | 'video' | 'audio' | 'document',
  extension: string
): string {
  const ext = (extension || MEDIA_EXTENSION_BY_TYPE[detectedType]).toLowerCase();
  if (detectedType === 'image') {
    const normalizedSubType = ext === 'jpg' ? 'jpeg' : ext;
    const mime = `image/${normalizedSubType}`;
    return mime === 'image/jpg' ? 'image/jpeg' : mime;
  }
  if (detectedType === 'video') {
    return `video/${ext === 'mov' ? 'quicktime' : ext}`;
  }
  if (detectedType === 'audio') {
    return `audio/${ext === 'mp3' ? 'mpeg' : ext}`;
  }
  return ext === 'pdf' ? 'application/pdf' : 'application/octet-stream';
}

/**
 * Prepare local media file for Phase 6C Two-Stage Outbox.
 * Copies file to AppStorage/media/ if needed and returns local metadata without triggering legacy uploads.
 */
export async function prepareLocalMedia(
  fileUri: string,
  mediaTypeOverride?: 'image' | 'video' | 'audio' | 'document'
): Promise<ProcessedMediaResult> {
  const rawExtension = extractFileExtension(fileUri);

  let detectedType: 'image' | 'video' | 'audio' | 'document' = mediaTypeOverride || 'image';
  if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(rawExtension)) {
    detectedType = 'video';
  } else if (['mp3', 'm4a', 'wav', 'aac', 'ogg'].includes(rawExtension)) {
    detectedType = 'audio';
  } else if (['pdf', 'doc', 'docx', 'txt', 'zip'].includes(rawExtension)) {
    detectedType = 'document';
  }

  const extension = rawExtension || MEDIA_EXTENSION_BY_TYPE[detectedType];
  const fileName = `chat_media_${Date.now()}.${extension}`;
  const mediaDir = `${FileSystem.documentDirectory}AppStorage/media/`;
  const localDest = `${mediaDir}${fileName}`;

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
  if (!fileUri || typeof fileUri !== 'string') {
    throw new Error('Cannot upload empty or invalid media URI');
  }

  const rawExtension = extractFileExtension(fileUri);

  let detectedType: 'image' | 'video' | 'audio' | 'document' = mediaTypeOverride || 'image';
  if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(rawExtension)) {
    detectedType = 'video';
  } else if (['mp3', 'm4a', 'wav', 'aac', 'ogg'].includes(rawExtension)) {
    detectedType = 'audio';
  } else if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(rawExtension)) {
    detectedType = 'image';
  }

  const extension = rawExtension || MEDIA_EXTENSION_BY_TYPE[detectedType];
  const cleanSegment = fileUri.split('?')[0].split('#')[0].split('/').pop() || '';
  const hasValidNameWithExt = Boolean(rawExtension && cleanSegment && !cleanSegment.includes('%'));
  const fileName = hasValidNameWithExt ? cleanSegment : `upload_${Date.now()}.${extension}`;
  const fileType = normalizeMediaMimeType(detectedType, extension);

  // Fallback: Post via Upload endpoint (Cloudinary / Free CDN handling)
  try {
    const formData = new FormData();

    formData.append('file', {
      uri: fileUri,
      name: fileName,
      type: fileType,
    } as any);

    const res = await axiosClient.post(ENDPOINTS.UPLOAD, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });

    if (res.data?.success === false) {
      throw new Error(
        res.data?.error?.message || res.data?.message || 'Server rejected media upload'
      );
    }

    const responseData = res.data?.data || res.data;
    const uploadedUrl =
      responseData?.url ||
      responseData?.fileUrl ||
      responseData?.filePath ||
      (typeof responseData === 'string' ? responseData : null);

    if (!uploadedUrl || typeof uploadedUrl !== 'string' || uploadedUrl.startsWith('file://')) {
      throw new Error(
        res.data?.error?.message || res.data?.message || 'Server returned invalid uploaded media URL'
      );
    }

    return {
      url: uploadedUrl,
      provider: 'transient_relay',
      type: detectedType,
      fileName,
    };
  } catch (uploadErr: any) {
    const errorMessage =
      uploadErr?.response?.data?.error?.message ||
      uploadErr?.response?.data?.message ||
      uploadErr?.message ||
      'Failed to upload media file to server';
    console.error('[MediaManager] Upload error:', uploadErr?.response?.data || errorMessage);
    throw new Error(errorMessage);
  }
}

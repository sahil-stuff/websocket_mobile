import { getGoogleDriveToken, uploadFileToGoogleDrive } from '../services/googleDriveService';
import { axiosClient } from '../core/api/axiosClient';
import { ENDPOINTS } from '../core/api/endpoints';

export interface ProcessedMediaResult {
  url: string;
  provider: 'google_drive' | 'cloudinary' | 'p2p_local' | 'external_url';
  providerFileId?: string;
  type: 'image' | 'video' | 'audio' | 'document';
  fileName?: string;
  fileSize?: number;
}

/**
 * Universal Media Upload & Routing Engine.
 * - Routes to User's Personal Google Drive if connected (0 server disk usage).
 * - Fallbacks to Free Cloud Provider or local reference if not connected.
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

  // 1. Check if User connected Google Drive Account
  const googleDriveToken = await getGoogleDriveToken();
  if (googleDriveToken) {
    try {
      console.log('[MediaManager] Uploading directly to User Personal Google Drive...');
      const driveResult = await uploadFileToGoogleDrive(fileUri, googleDriveToken);
      return {
        url: driveResult.directUrl,
        provider: 'google_drive',
        providerFileId: driveResult.fileId,
        type: detectedType,
        fileName: driveResult.fileName,
      };
    } catch (driveErr) {
      console.warn('[MediaManager] Google Drive upload failed, trying fallback...', driveErr);
    }
  }

  // 2. Fallback: Post via Upload endpoint (Cloudinary / Free CDN handling)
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
    const uploadedUrl = responseData?.url || responseData?.fileUrl || responseData?.filePath || responseData;

    return {
      url: uploadedUrl,
      provider: 'cloudinary',
      type: detectedType,
      fileName,
    };
  } catch (uploadErr) {
    console.warn('[MediaManager] Fallback upload error, using local device path...', uploadErr);
    return {
      url: fileUri,
      provider: 'p2p_local',
      type: detectedType,
    };
  }
}

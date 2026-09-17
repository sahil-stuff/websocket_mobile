import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';

const GOOGLE_DRIVE_TOKEN_KEY = '@google_drive_access_token';
const GOOGLE_DRIVE_FOLDER_NAME = 'WebSocketApp_Media';
const GOOGLE_DRIVE_FOLDER_ID_KEY = '@google_drive_folder_id';

export interface GoogleDriveUploadResult {
  fileId: string;
  directUrl: string;
  fileName: string;
  mimeType: string;
}

/**
 * Gets or stores the active Google Drive access token.
 */
export const getGoogleDriveToken = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(GOOGLE_DRIVE_TOKEN_KEY);
  } catch (err) {
    console.error('Failed to get Google Drive token', err);
    return null;
  }
};

export const saveGoogleDriveToken = async (token: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(GOOGLE_DRIVE_TOKEN_KEY, token);
  } catch (err) {
    console.error('Failed to save Google Drive token', err);
  }
};

export const clearGoogleDriveToken = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(GOOGLE_DRIVE_TOKEN_KEY);
    await AsyncStorage.removeItem(GOOGLE_DRIVE_FOLDER_ID_KEY);
  } catch (err) {
    console.error('Failed to clear Google Drive token', err);
  }
};

/**
 * Finds or creates the dedicated WebSocketApp_Media folder in the user's Google Drive.
 */
export const getOrCreateMediaFolder = async (accessToken: string): Promise<string | null> => {
  try {
    const cachedFolderId = await AsyncStorage.getItem(GOOGLE_DRIVE_FOLDER_ID_KEY);
    if (cachedFolderId) {
      return cachedFolderId;
    }

    // Search for existing folder
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=name='${GOOGLE_DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false&fields=files(id,name)`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const searchData = await searchRes.json();

    if (searchData.files && searchData.files.length > 0) {
      const folderId = searchData.files[0].id;
      await AsyncStorage.setItem(GOOGLE_DRIVE_FOLDER_ID_KEY, folderId);
      return folderId;
    }

    // Create new folder
    const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: GOOGLE_DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    const createData = await createRes.json();
    if (createData.id) {
      await AsyncStorage.setItem(GOOGLE_DRIVE_FOLDER_ID_KEY, createData.id);
      return createData.id;
    }

    return null;
  } catch (err) {
    console.error('Error finding/creating Google Drive folder:', err);
    return null;
  }
};

/**
 * Uploads a local file (photo/video) directly to the user's personal Google Drive folder,
 * sets public read permission, and returns Google's direct CDN stream URL.
 */
export const uploadFileToGoogleDrive = async (
  fileUri: string,
  accessToken: string,
  customName?: string
): Promise<GoogleDriveUploadResult> => {
  try {
    const folderId = await getOrCreateMediaFolder(accessToken);
    const fileName = customName || fileUri.split('/').pop() || `media_${Date.now()}`;
    const extension = fileName.split('.').pop()?.toLowerCase() || '';

    let mimeType = 'application/octet-stream';
    if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extension)) {
      mimeType = extension === 'jpg' ? 'image/jpeg' : `image/${extension}`;
    } else if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(extension)) {
      mimeType = extension === 'mov' ? 'video/quicktime' : `video/${extension}`;
    } else if (['mp3', 'm4a', 'wav', 'aac'].includes(extension)) {
      mimeType = `audio/${extension}`;
    }

    // Prepare multipart metadata and file content
    const metadata = {
      name: fileName,
      mimeType,
      parents: folderId ? [folderId] : undefined,
    };

    const fileBase64 = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const boundary = 'foo_bar_baz';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${mimeType}\r\n` +
      'Content-Transfer-Encoding: base64\r\n\r\n' +
      fileBase64 +
      closeDelimiter;

    // Execute upload to Google Drive API
    const uploadRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartRequestBody,
    });

    const uploadData = await uploadRes.json();
    if (!uploadData.id) {
      throw new Error(uploadData.error?.message || 'Google Drive upload failed');
    }

    const fileId = uploadData.id;

    // Set permission to anyone with link (reader) so other app users can view/stream it
    await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    });

    // High-performance direct CDN URL for Google Drive files
    const directUrl = `https://lh3.googleusercontent.com/d/${fileId}`;

    return {
      fileId,
      directUrl,
      fileName,
      mimeType,
    };
  } catch (err: any) {
    console.error('Google Drive upload error:', err);
    throw err;
  }
};

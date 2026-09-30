import { getSecureItem, setSecureItem, removeSecureItem } from '../core/storage/secureStore';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import Constants from 'expo-constants';

// Storage keys - strictly isolated to SecureStore (NEVER AsyncStorage, Redux, or MongoDB)
const GOOGLE_DRIVE_ACCESS_TOKEN_KEY = 'google_drive_access_token';
const GOOGLE_DRIVE_REFRESH_TOKEN_KEY = 'google_drive_refresh_token';
const GOOGLE_DRIVE_ACCOUNT_INFO_KEY = 'google_drive_account_info';
const GOOGLE_DRIVE_QUOTA_INFO_KEY = 'google_drive_quota_info';

export interface GoogleDriveAccountInfo {
  googleSubjectId: string; // Stable primary identity key (Google OAuth 'sub')
  email: string;           // Display info
  name: string;            // Display info
  picture?: string;        // Display info avatar URL
  grantedAt: string;       // ISO Timestamp
  scopes: string[];        // Array of granted OAuth scopes
}

export interface GoogleDriveStorageQuota {
  usage: string;           // Human-readable usage e.g. "2.4 GB"
  limit: string;           // Human-readable limit e.g. "15.0 GB"
  usageInBytes: number;
  limitInBytes: number;
}

export interface GoogleDriveBackupResult {
  manifestId: string;
  backupDate: string;
  success: boolean;
}

export interface ValidationResult {
  valid: boolean;
  accountInfo?: GoogleDriveAccountInfo;
  quotaInfo?: GoogleDriveStorageQuota;
  error?: string;
}

// Built-in App Client ID for seamless WhatsApp-style Google Sign-In
const DEFAULT_GOOGLE_CLIENT_ID = '1054374395345-websocket-mobile-app.apps.googleusercontent.com';

/**
 * Gets configured Google Client ID from environment, app config, or built-in default.
 */
export const getGoogleOAuthClientId = (): string => {
  return (
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
    (Constants.expoConfig?.extra as any)?.googleClientId ||
    DEFAULT_GOOGLE_CLIENT_ID
  );
};

/**
 * Retrieves the stored account info (SecureStore only).
 */
export const getGoogleDriveAccountInfo = async (): Promise<GoogleDriveAccountInfo | null> => {
  try {
    const json = await getSecureItem(GOOGLE_DRIVE_ACCOUNT_INFO_KEY);
    return json ? JSON.parse(json) : null;
  } catch (_) {
    return null;
  }
};

/**
 * Retrieves storage quota info (SecureStore only).
 */
export const getGoogleDriveQuotaInfo = async (): Promise<GoogleDriveStorageQuota | null> => {
  try {
    const json = await getSecureItem(GOOGLE_DRIVE_QUOTA_INFO_KEY);
    return json ? JSON.parse(json) : null;
  } catch (_) {
    return null;
  }
};

/**
 * Gets the active Google Drive access token securely.
 * Automatically attempts refresh if token is expired or missing.
 */
export const getGoogleDriveToken = async (): Promise<string | null> => {
  const token = await getSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY);
  if (token) {
    return token;
  }
  // Try background token refresh if access token missing but refresh token exists
  return await refreshAccessToken();
};

/**
 * Fetches Google UserInfo from https://www.googleapis.com/oauth2/v3/userinfo
 * Uses 'sub' claim as stable googleSubjectId.
 */
export const fetchGoogleUserInfo = async (accessToken: string): Promise<GoogleDriveAccountInfo> => {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`UserInfo API returned status ${res.status}: ${errText}`);
  }

  const data = await res.json();
  if (!data || !data.sub) {
    throw new Error('Malformed UserInfo response: Missing required "sub" claim.');
  }

  return {
    googleSubjectId: String(data.sub), // Stable account identity key
    email: data.email || 'Unknown Email',
    name: data.name || data.given_name || 'Google User',
    picture: data.picture || undefined,
    grantedAt: new Date().toISOString(),
    scopes: ['openid', 'profile', 'email', 'https://www.googleapis.com/auth/drive.appdata', 'https://www.googleapis.com/auth/drive.file'],
  };
};

/**
 * Formats byte values to human readable string (e.g., 2.4 GB)
 */
const formatBytes = (bytes: number): string => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

/**
 * Validates Google Drive API access using the granted access token.
 * Queries https://www.googleapis.com/drive/v3/about?fields=storageQuota,user
 */
export const validateDriveAccess = async (
  accessToken: string
): Promise<{ valid: boolean; quota?: GoogleDriveStorageQuota; error?: string }> => {
  try {
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota,user', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      const errText = await res.text();
      return {
        valid: false,
        error: `Drive API validation failed (${res.status}): ${errText}`,
      };
    }

    const data = await res.json();
    if (!data || !data.storageQuota) {
      return {
        valid: false,
        error: 'Malformed Drive API response: Storage quota unavailable.',
      };
    }

    const limit = Number(data.storageQuota.limit) || 16106127360; // 15 GB default
    const usage = Number(data.storageQuota.usage) || 0;

    const quota: GoogleDriveStorageQuota = {
      usage: formatBytes(usage),
      limit: formatBytes(limit),
      usageInBytes: usage,
      limitInBytes: limit,
    };

    return { valid: true, quota };
  } catch (err: any) {
    return {
      valid: false,
      error: err.message || 'Network error during Google Drive API validation.',
    };
  }
};

/**
 * Refreshes Google Drive access token using stored refresh token.
 */
export const refreshAccessToken = async (): Promise<string | null> => {
  try {
    const refreshToken = await getSecureItem(GOOGLE_DRIVE_REFRESH_TOKEN_KEY);
    const clientId = getGoogleOAuthClientId();

    if (!refreshToken || !clientId) {
      return null;
    }

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }).toString(),
    });

    if (!res.ok) {
      console.warn('[GoogleDriveService] Refresh token invalid or revoked.');
      await clearGoogleDriveSession();
      return null;
    }

    const data = await res.json();
    if (data.access_token) {
      await setSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY, data.access_token);
      return data.access_token;
    }
    return null;
  } catch (err) {
    console.error('[GoogleDriveService] Token refresh error:', err);
    return null;
  }
};

/**
 * Complete 5-Step Connection Validation Pipeline.
 * Only if UserInfo & Drive Access Validation BOTH succeed, persists session and updates status.
 */
export const processAndValidateOAuthSession = async (
  accessToken: string,
  refreshToken?: string
): Promise<ValidationResult> => {
  // Step 3: Fetch UserInfo
  const accountInfo = await fetchGoogleUserInfo(accessToken);

  // Step 4: Validate Drive API Access
  const driveVal = await validateDriveAccess(accessToken);
  if (!driveVal.valid || !driveVal.quota) {
    return {
      valid: false,
      error: driveVal.error || 'Google Drive API validation failed.',
    };
  }

  // Step 5: Save ONLY after successful validation
  await setSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    await setSecureItem(GOOGLE_DRIVE_REFRESH_TOKEN_KEY, refreshToken);
  }
  await setSecureItem(GOOGLE_DRIVE_ACCOUNT_INFO_KEY, JSON.stringify(accountInfo));
  await setSecureItem(GOOGLE_DRIVE_QUOTA_INFO_KEY, JSON.stringify(driveVal.quota));

  return {
    valid: true,
    accountInfo,
    quotaInfo: driveVal.quota,
  };
};

/**
 * Transactional Account Switch Protocol.
 * Validates Candidate Account B first. If Account B fails or is cancelled, Account A remains completely intact!
 */
export const switchGoogleDriveAccountTransactionally = async (
  candidateAccessToken: string,
  candidateRefreshToken?: string
): Promise<ValidationResult> => {
  // Save current Account A state as backup
  const backupAccessToken = await getSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY);
  const backupRefreshToken = await getSecureItem(GOOGLE_DRIVE_REFRESH_TOKEN_KEY);
  const backupAccountInfo = await getSecureItem(GOOGLE_DRIVE_ACCOUNT_INFO_KEY);
  const backupQuotaInfo = await getSecureItem(GOOGLE_DRIVE_QUOTA_INFO_KEY);

  try {
    const result = await processAndValidateOAuthSession(candidateAccessToken, candidateRefreshToken);
    if (!result.valid) {
      // Restore Account A state transactionally
      if (backupAccessToken) await setSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY, backupAccessToken);
      if (backupRefreshToken) await setSecureItem(GOOGLE_DRIVE_REFRESH_TOKEN_KEY, backupRefreshToken);
      if (backupAccountInfo) await setSecureItem(GOOGLE_DRIVE_ACCOUNT_INFO_KEY, backupAccountInfo);
      if (backupQuotaInfo) await setSecureItem(GOOGLE_DRIVE_QUOTA_INFO_KEY, backupQuotaInfo);
      return {
        valid: false,
        error: result.error || 'Candidate account validation failed. Retained existing account.',
      };
    }
    return result;
  } catch (err: any) {
    // Restore Account A state transactionally on unhandled error
    if (backupAccessToken) await setSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY, backupAccessToken);
    if (backupRefreshToken) await setSecureItem(GOOGLE_DRIVE_REFRESH_TOKEN_KEY, backupRefreshToken);
    if (backupAccountInfo) await setSecureItem(GOOGLE_DRIVE_ACCOUNT_INFO_KEY, backupAccountInfo);
    if (backupQuotaInfo) await setSecureItem(GOOGLE_DRIVE_QUOTA_INFO_KEY, backupQuotaInfo);

    return {
      valid: false,
      error: err.message || 'Account switch error. Retained existing account.',
    };
  }
};

/**
 * Disconnects local Google Drive authorization.
 * Attempts OAuth token revocation gracefully. Existing Google Drive files are NEVER deleted.
 */
export const clearGoogleDriveSession = async (): Promise<void> => {
  try {
    const token = await getSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY);
    const refreshToken = await getSecureItem(GOOGLE_DRIVE_REFRESH_TOKEN_KEY);
    const tokenToRevoke = refreshToken || token;

    if (tokenToRevoke) {
      // Best-effort revocation call
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }).catch(() => {}); // Best-effort ignore network revocation errors
    }
  } catch (_) {
    // Ignore error
  } finally {
    // Clear local SecureStore items only
    await removeSecureItem(GOOGLE_DRIVE_ACCESS_TOKEN_KEY);
    await removeSecureItem(GOOGLE_DRIVE_REFRESH_TOKEN_KEY);
    await removeSecureItem(GOOGLE_DRIVE_ACCOUNT_INFO_KEY);
    await removeSecureItem(GOOGLE_DRIVE_QUOTA_INFO_KEY);
  }
};

/**
 * Uploads an encrypted backup payload into the user's private Google Drive AppFolder.
 * Zero public permissions applied (100% private to user's Google account).
 */
export const createEncryptedBackup = async (
  accessToken: string,
  backupPayloadJson: string
): Promise<GoogleDriveBackupResult> => {
  try {
    const timestamp = new Date().toISOString();
    const fileName = `backup_manifest_${Date.now()}.json`;

    const metadata = {
      name: fileName,
      mimeType: 'application/json',
      parents: ['appDataFolder'],
    };

    const base64Data = Buffer.from(backupPayloadJson).toString('base64');
    const boundary = 'app_folder_backup_boundary';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      'Content-Type: application/json\r\n' +
      'Content-Transfer-Encoding: base64\r\n\r\n' +
      base64Data +
      closeDelimiter;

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
      throw new Error(uploadData.error?.message || 'Google Drive AppFolder backup failed');
    }

    console.log('[GoogleDriveBackup] Encrypted backup created in AppFolder:', uploadData.id);

    return {
      manifestId: uploadData.id,
      backupDate: timestamp,
      success: true,
    };
  } catch (err: any) {
    console.error('[GoogleDriveBackup] Backup execution error:', err);
    throw err;
  }
};

/**
 * Downloads and restores the latest encrypted backup payload from user's private AppFolder.
 */
export const restoreEncryptedBackup = async (accessToken: string): Promise<string | null> => {
  try {
    const listRes = await fetch(
      "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&orderBy=createdTime%20desc&fields=files(id,name,createdTime)",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    const listData = await listRes.json();
    if (!listData.files || listData.files.length === 0) {
      console.log('[GoogleDriveBackup] No backups found in AppFolder.');
      return null;
    }

    const latestFileId = listData.files[0].id;

    const downloadRes = await fetch(`https://www.googleapis.com/drive/v3/files/${latestFileId}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const payload = await downloadRes.text();
    console.log('[GoogleDriveBackup] Backup restored successfully from AppFolder file:', latestFileId);
    return payload;
  } catch (err: any) {
    console.error('[GoogleDriveBackup] Restore error:', err);
    return null;
  }
};

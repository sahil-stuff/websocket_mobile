import { processAndRouteMedia } from '../../utils/mediaManager';

/**
 * Enhanced uploadMedia function:
 * Delegates to processAndRouteMedia, directing uploads to the User's Personal Google Drive
 * (or free fallback) while returning a standard response object for seamless backwards compatibility.
 */
export const uploadMedia = async (
  uri: string,
  mediaTypeOverride?: 'image' | 'video' | 'audio'
) => {
  const result = await processAndRouteMedia(uri, mediaTypeOverride);
  if (!result?.url) {
    throw new Error('Media upload completed without a valid URL');
  }
  return {
    success: true,
    data: {
      url: result.url,
      provider: result.provider,
      providerFileId: result.providerFileId,
      type: result.type,
    },
    url: result.url,
    fileUrl: result.url,
    filePath: result.url,
  };
};

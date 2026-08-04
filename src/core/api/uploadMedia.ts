import { axiosClient } from './axiosClient';
import { ENDPOINTS } from './endpoints';

export const uploadMedia = async (uri: string) => {
  const formData = new FormData();
  formData.append('file', {
    uri,
    name: 'photo.jpg',
    type: 'image/jpeg',
  } as any);

  const response = await axiosClient.post(ENDPOINTS.UPLOAD, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  return response.data;
};

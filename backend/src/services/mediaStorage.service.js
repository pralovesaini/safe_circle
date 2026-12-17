import { v2 as cloudinary } from 'cloudinary';
import { ENV } from '../config/env.js';

const hasCloudinaryConfig = () =>
  Boolean(
    ENV.CLOUDINARY_URL ||
      (ENV.CLOUDINARY_CLOUD_NAME && ENV.CLOUDINARY_API_KEY && ENV.CLOUDINARY_API_SECRET)
  );

const hasImageKitConfig = () => Boolean(ENV.IMAGEKIT_PRIVATE_KEY);

export const getConfiguredMediaProvider = () => {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_CLOUD_MEDIA_IN_TESTS !== 'true') {
    return 'MONGODB';
  }
  if (hasCloudinaryConfig()) return 'CLOUDINARY';
  if (hasImageKitConfig()) return 'IMAGEKIT';
  return 'MONGODB';
};

const configureCloudinary = () => {
  if (ENV.CLOUDINARY_CLOUD_NAME && ENV.CLOUDINARY_API_KEY && ENV.CLOUDINARY_API_SECRET) {
    cloudinary.config({
      cloud_name: ENV.CLOUDINARY_CLOUD_NAME,
      api_key: ENV.CLOUDINARY_API_KEY,
      api_secret: ENV.CLOUDINARY_API_SECRET,
      secure: true
    });
  } else if (ENV.CLOUDINARY_URL) {
    cloudinary.config({ secure: true });
  }
};

export const uploadKycAsset = async ({
  buffer,
  mimeType,
  fileName,
  folder = 'safecircle/kyc',
  resourceType = 'auto'
}) => {
  const provider = getConfiguredMediaProvider();

  if (provider === 'CLOUDINARY') {
    configureCloudinary();
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: resourceType,
          public_id: fileName.replace(/\.[^/.]+$/, '')
        },
        (error, uploaded) => {
          if (error) return reject(error);
          resolve(uploaded);
        }
      );
      stream.end(buffer);
    });

    return {
      provider: 'CLOUDINARY',
      url: result.secure_url || result.url,
      publicId: result.public_id || null
    };
  }

  if (provider === 'IMAGEKIT') {
    const authToken = Buffer.from(`${ENV.IMAGEKIT_PRIVATE_KEY}:`).toString('base64');
    const formData = new FormData();
    const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
    formData.append('file', blob, fileName);
    formData.append('fileName', fileName);
    formData.append('folder', `/${folder}`);
    formData.append('useUniqueFileName', 'true');

    const response = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authToken}`
      },
      body: formData
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.url) {
      throw new Error(data?.message || `ImageKit upload failed (${response.status})`);
    }

    return {
      provider: 'IMAGEKIT',
      url: data.url,
      publicId: data.fileId || null
    };
  }

  return {
    provider: 'MONGODB',
    url: null,
    publicId: null
  };
};

export default {
  getConfiguredMediaProvider,
  uploadKycAsset
};

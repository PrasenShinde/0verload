const { v2: cloudinary } = require('cloudinary');
const env = require('./env');

const isCloudinaryConfigured = Boolean(
  env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret
);

if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true,
  });
} else if (env.fileStorage === 'cloudinary') {
  console.warn('[cloudinary] Not configured — uploads will be rejected until CLOUDINARY_* env vars are set.');
}

/**
 * Upload a buffer to Cloudinary as a "raw" resource (any file type, kept byte-for-byte).
 * `type: 'authenticated'` means the file can only be fetched through a signed URL, which the API
 * generates after checking the caller's project access.
 */
function uploadRawBuffer(buffer, { folder, publicId, type = 'authenticated' }) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: 'raw', type, folder, public_id: publicId, overwrite: false },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    stream.end(buffer);
  });
}

// Kept for backward compatibility with any code that still imports it.
const uploadPdfBuffer = (buffer, opts) => uploadRawBuffer(buffer, { ...opts, type: 'upload' });

function deleteRawAsset(publicId, type = 'upload') {
  return cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type, invalidate: true });
}

/** Signed delivery URL for an authenticated raw asset (or the plain URL for legacy public ones). */
function deliveryUrl(publicId, type = 'upload') {
  return cloudinary.url(publicId, {
    resource_type: 'raw',
    type,
    secure: true,
    sign_url: type === 'authenticated',
  });
}

module.exports = {
  cloudinary,
  isCloudinaryConfigured,
  uploadRawBuffer,
  uploadPdfBuffer,
  deleteRawAsset,
  deliveryUrl,
};

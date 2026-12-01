const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const env = require('../config/env');
const ApiError = require('./ApiError');
const cloud = require('../config/cloudinary');

/**
 * File storage adapter.
 * - 'cloudinary' (default, production): raw resources, uploaded as `authenticated` so they can only
 *   be fetched with a signed URL that the API builds after an access check.
 * - 'local' (FILE_STORAGE=local, development only): files under backend/uploads. Render's disk is
 *   ephemeral, so never use this in production.
 */
const LOCAL_ROOT = path.resolve(process.env.LOCAL_UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));

function isConfigured() {
  return env.fileStorage === 'local' || cloud.isCloudinaryConfigured;
}

function assertConfigured() {
  if (!isConfigured()) {
    throw new ApiError(503, 'File storage is not configured on the server. Set the CLOUDINARY_* variables.');
  }
}

/** Saves bytes and returns the fields to store on the ProjectFile record. */
async function save(buffer, { folder, publicId }) {
  if (env.fileStorage === 'local') {
    const dir = path.join(LOCAL_ROOT, folder);
    await fsp.mkdir(dir, { recursive: true });
    const key = path.posix.join(folder, publicId);
    await fsp.writeFile(path.join(LOCAL_ROOT, key), buffer, { flag: 'wx' });
    return { storage: 'local', publicId: key, deliveryType: 'authenticated', url: '' };
  }

  let result;
  try {
    result = await cloud.uploadRawBuffer(buffer, { folder, publicId, type: 'authenticated' });
  } catch (err) {
    // Surface Cloudinary's reason (bad cloud name/key, quota, size limit…) instead of a generic 500.
    console.error('[files] Cloudinary upload failed:', err.http_code, err.message);
    throw new ApiError(
      502,
      `File storage rejected the upload${err.http_code ? ` (${err.http_code})` : ''}: ${err.message || 'unknown error'}. ` +
        'Check the CLOUDINARY_* settings and your plan’s file size limit.'
    );
  }
  return { storage: 'cloudinary', publicId: result.public_id, deliveryType: 'authenticated', url: '' };
}

function localPath(file) {
  const full = path.resolve(LOCAL_ROOT, file.publicId);
  if (!full.startsWith(LOCAL_ROOT + path.sep)) throw new ApiError(400, 'Invalid file location');
  return full;
}

async function remove(file) {
  if (file.storage === 'local') {
    await fsp.rm(localPath(file), { force: true });
    return;
  }
  if (cloud.isCloudinaryConfigured) await cloud.deleteRawAsset(file.publicId, file.deliveryType || 'upload');
}

/** Readable stream with the file's bytes (for the access-checked download endpoint). */
async function openStream(file) {
  if (file.storage === 'local') {
    const full = localPath(file);
    await fsp.access(full).catch(() => {
      throw new ApiError(404, 'The stored file is missing');
    });
    return fs.createReadStream(full);
  }
  const url = file.deliveryType === 'authenticated' ? cloud.deliveryUrl(file.publicId, 'authenticated') : file.url;
  if (!url) throw new ApiError(404, 'The stored file is missing');
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    console.error(`[files] Storage returned ${res.status} for ${file.publicId}`);
    throw new ApiError(502, 'Could not fetch the file from storage. Try again.');
  }
  return Readable.fromWeb(res.body);
}

module.exports = { isConfigured, assertConfigured, save, remove, openStream };

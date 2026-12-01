const multer = require('multer');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { BLOCKED_EXTENSIONS, extensionOf } = require('../utils/fileTypes');

const MAX_FILE_SIZE = env.uploadMaxMb * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 10;

// Memory storage: files go straight to the storage provider, never to Render's ephemeral disk.
// The cheap extension check runs here; full content checks happen in the controller.
const uploadFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES_PER_REQUEST },
  fileFilter: (_req, file, cb) => {
    const ext = extensionOf(file.originalname);
    if (BLOCKED_EXTENSIONS.has(ext)) {
      return cb(new ApiError(400, `“${file.originalname}” can’t be uploaded: .${ext} files can run code on a computer`));
    }
    cb(null, true);
  },
});

// Backward-compatible export name.
const uploadPdfs = uploadFiles;

module.exports = { uploadFiles, uploadPdfs, MAX_FILE_SIZE, MAX_FILES_PER_REQUEST };

const { ZodError } = require('zod');
const multer = require('multer');
const env = require('../config/env');
const { MAX_FILE_SIZE, MAX_FILES_PER_REQUEST } = require('./upload');
const ApiError = require('../utils/ApiError');

const notFound = (req, res) => {
  res.status(404).json({ error: { message: `Route not found: ${req.method} ${req.originalUrl}` } });
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, _req, res, _next) => {
  let status = err.statusCode || err.status || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err instanceof ZodError) {
    status = 400;
    details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    message = details[0]?.message || 'Validation failed';
  } else if (err.name === 'CastError') {
    status = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err.name === 'ValidationError') {
    status = 400;
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    message = details[0]?.message || 'Validation failed';
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {})[0];
    message = field ? `A record with this ${field} already exists` : 'Duplicate value';
  } else if (err instanceof multer.MulterError) {
    status = 400;
    message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `File is too large. The maximum size is ${Math.round(MAX_FILE_SIZE / 1024 / 1024)} MB.`
        : err.code === 'LIMIT_FILE_COUNT'
          ? `Too many files. Upload up to ${MAX_FILES_PER_REQUEST} files at a time.`
          : err.message;
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON';
  } else if (err.message?.startsWith('Not allowed by CORS')) {
    status = 403;
  }

  // Intentional ApiErrors (e.g. 503 storage not configured) keep their message and skip the stack trace.
  if (status >= 500 && !(err instanceof ApiError)) {
    console.error('[error]', err);
    if (env.isProduction) message = 'Internal server error';
  }

  res.status(status).json({ error: { message, ...(details && { details }) } });
};

module.exports = { notFound, errorHandler };

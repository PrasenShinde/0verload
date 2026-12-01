const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const env = require('./config/env');
const { notFound, errorHandler } = require('./middleware/error');

const authRoutes = require('./routes/auth.routes');
const organisationRoutes = require('./routes/organisation.routes');
const userRoutes = require('./routes/user.routes');
const projectRoutes = require('./routes/project.routes');
const invitationRoutes = require('./routes/invitation.routes');
const checklistRoutes = require('./routes/checklist.routes');
const notificationRoutes = require('./routes/notification.routes');

const app = express();

// Render (and most PaaS) sit behind a proxy — needed for correct client IPs in rate limiting.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (curl, health checks) that send no Origin header.
      if (!origin || env.clientUrls.includes(origin.replace(/\/$/, ''))) return callback(null, true);
      callback(new Error(`Not allowed by CORS: ${origin}`));
    },
    credentials: true,
  })
);
app.use(compression());
// Spreadsheet lead imports send up to 2000 rows as JSON; everything else keeps the 1 MB limit.
const jsonDefault = express.json({ limit: '1mb' });
const jsonImport = express.json({ limit: '6mb' });
app.use((req, res, next) => (/\/leads\/import$/.test(req.path) ? jsonImport : jsonDefault)(req, res, next));
if (env.nodeEnv !== 'test') app.use(morgan(env.isProduction ? 'combined' : 'dev'));

// Health check (used by Render and by the frontend's "server waking up" probe).
const health = (_req, res) => {
  res.json({
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};
app.get('/health', health);
app.get('/api/health', health);

app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { message: 'Too many requests. Slow down and try again shortly.' } },
  })
);

app.use('/api/auth', authRoutes);
app.use('/api/organisations', organisationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/invitations', invitationRoutes);
app.use('/api/checklist-templates', checklistRoutes);
app.use('/api/notifications', notificationRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;

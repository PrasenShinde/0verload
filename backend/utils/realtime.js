const { Server } = require('socket.io');
const mongoose = require('mongoose');
const env = require('../config/env');
const User = require('../models/User');
const Project = require('../models/Project');
const { verifyJwt } = require('./token');
const { loadMembershipMap } = require('./access');

/**
 * Real-time layer (Socket.IO on the same HTTP server as the API — no extra service to run).
 * - Connections must present a valid JWT (`auth: { token }`); the user is loaded from the database.
 * - Every socket joins its private `user:<id>` room (notifications).
 * - `chat:join` puts a socket in `project:<id>` only after checking project access in the database,
 *   and access is re-checked on every broadcast, so removed members stop receiving messages.
 * Messages are written through the REST API (validated, rate-limited); sockets only deliver them.
 */
let io = null;

const projectRoom = (id) => `project:${id}`;
const userRoom = (id) => `user:${id}`;

/** 'admin' | 'user' | null — same rules as middleware/auth.js projectRoleFor. */
function roleOn(project, memberships, userId) {
  const orgRole = memberships.get(String(project.organisation));
  if (!orgRole) return null;
  if (orgRole === 'admin') return 'admin';
  if (!project.assignedUsers.some((u) => String(u) === String(userId))) return null;
  return (project.managers || []).some((u) => String(u) === String(userId)) ? 'admin' : 'user';
}

async function canAccessProject(userId, projectId) {
  if (!mongoose.isValidObjectId(projectId)) return false;
  const project = await Project.findById(projectId).select('organisation assignedUsers managers').lean();
  if (!project) return false;
  return Boolean(roleOn(project, await loadMembershipMap(userId), userId));
}

function attachRealtime(server) {
  io = new Server(server, {
    path: '/socket.io',
    cors: { origin: env.clientUrls, credentials: true },
    // Render's proxy and some corporate networks drop idle connections; ping more often than the default.
    pingInterval: 20000,
    pingTimeout: 20000,
    maxHttpBufferSize: 16 * 1024,
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('unauthorized'));
      const payload = verifyJwt(token);
      const user = await User.findById(payload.sub).select('name email').lean();
      if (!user) return next(new Error('unauthorized'));
      socket.data.userId = String(user._id);
      socket.data.name = user.name;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(userRoom(socket.data.userId));

    socket.on('chat:join', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const projectId = String(payload?.projectId || '');
        if (!(await canAccessProject(socket.data.userId, projectId))) return reply({ ok: false, error: 'forbidden' });
        socket.join(projectRoom(projectId));
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'error' });
      }
    });

    socket.on('chat:leave', (payload) => {
      if (payload?.projectId) socket.leave(projectRoom(String(payload.projectId)));
    });

    // Typing indicator: only relayed inside a room the socket was allowed to join.
    socket.on('chat:typing', (payload) => {
      const room = projectRoom(String(payload?.projectId || ''));
      if (!socket.rooms.has(room)) return;
      socket.to(room).emit('chat:typing', { projectId: String(payload.projectId), user: { _id: socket.data.userId, name: socket.data.name } });
    });
  });

  return io;
}

/** Sends an event to every socket in a project room whose user still has access to the project. */
async function emitToProject(projectId, event, data) {
  if (!io) return;
  const room = projectRoom(projectId);
  const sockets = await io.in(room).fetchSockets();
  if (!sockets.length) return;
  const project = await Project.findById(projectId).select('organisation assignedUsers managers').lean();
  const userIds = [...new Set(sockets.map((s) => s.data.userId))];
  const allowed = new Set();
  await Promise.all(
    userIds.map(async (uid) => {
      if (project && roleOn(project, await loadMembershipMap(uid), uid)) allowed.add(uid);
    })
  );
  for (const s of sockets) {
    if (allowed.has(s.data.userId)) s.emit(event, data);
    else s.leave(room);
  }
}

function emitToUser(userId, event, data) {
  if (io) io.to(userRoom(userId)).emit(event, data);
}

/** Removes a user's sockets from a project room (e.g. after they are removed from the project). */
function leaveProject(userId, projectId) {
  if (io) io.in(userRoom(userId)).socketsLeave(projectRoom(projectId));
}

function closeRealtime() {
  if (io) io.close();
  io = null;
}

module.exports = { attachRealtime, emitToProject, emitToUser, leaveProject, closeRealtime, canAccessProject };

import { io } from 'socket.io-client';
import { API_URL, tokenStore } from '@/api/client';

/**
 * One shared Socket.IO connection per signed-in session (project chat + notifications).
 * Authenticates with the same JWT as the REST API; reconnects automatically with backoff.
 */
let socket = null;
let currentToken = null;
const listeners = new Set();

function notify(state) {
  listeners.forEach((fn) => fn(state));
}

export function connectRealtime() {
  const token = tokenStore.get();
  if (!token) return null;
  if (socket && currentToken === token) return socket;
  disconnectRealtime();
  currentToken = token;
  socket = io(API_URL, {
    path: '/socket.io',
    auth: (cb) => cb({ token: tokenStore.get() }),
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
    randomizationFactor: 0.5,
    timeout: 20000,
  });
  socket.on('connect', () => notify('connected'));
  socket.on('disconnect', () => notify('disconnected'));
  socket.on('connect_error', () => notify('disconnected'));
  return socket;
}

export function disconnectRealtime() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = null;
  currentToken = null;
  notify('disconnected');
}

export const getSocket = () => socket;
export const isConnected = () => Boolean(socket?.connected);

export function onConnectionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

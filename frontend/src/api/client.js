import axios from 'axios';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '').replace(/\/api$/, '');

const TOKEN_KEY = 'pm_token';

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token) => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* storage unavailable */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

const emit = (name) => window.dispatchEvent(new CustomEvent(name));

/*
 * Cold-start detection: Render's free tier sleeps when idle and the first request
 * can take 30–60s. If any request is still pending after SLOW_AFTER_MS we emit
 * `server:slow`; once everything settles we emit `server:ready`.
 */
const SLOW_AFTER_MS = 3500;
let pending = 0;
let slowTimer = null;

function trackStart(config) {
  if (config.skipSlowTracking) return;
  pending += 1;
  if (!slowTimer) slowTimer = setTimeout(() => emit('server:slow'), SLOW_AFTER_MS);
}

function trackEnd(config) {
  if (config?.skipSlowTracking) return;
  pending = Math.max(0, pending - 1);
  if (pending === 0) {
    clearTimeout(slowTimer);
    slowTimer = null;
    emit('server:ready');
  }
}

export const api = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 90_000,
});

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  trackStart(config);
  return config;
});

/*
 * Retries: only safe, idempotent reads (GET/HEAD) are retried automatically — never a POST/PATCH/
 * DELETE, so nothing is submitted twice and forms keep what was typed. Network errors, timeouts and
 * 502/503/504 (Render returns these while an instance is starting) are retried up to MAX_RETRIES
 * times with exponential backoff and full jitter.
 */
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 8000;
export const backoffDelay = (attempt, base = BASE_DELAY_MS, cap = MAX_DELAY_MS) =>
  Math.round(Math.random() * Math.min(cap, base * 2 ** attempt));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isTransient = (error) =>
  !error.response ? error.code !== 'ERR_CANCELED' : [502, 503, 504].includes(error.response.status);

api.interceptors.response.use(
  (response) => {
    trackEnd(response.config);
    return response;
  },
  async (error) => {
    const config = error.config;
    trackEnd(config);
    // Auto logout on 401 (expired/invalid token) — except for the login call itself.
    if (error.response?.status === 401 && !config?.skipAuthRedirect) {
      tokenStore.clear();
      emit('auth:logout');
    }
    const method = (config?.method || 'get').toLowerCase();
    if (config && !config.skipRetry && ['get', 'head'].includes(method) && isTransient(error)) {
      config.__retryCount = (config.__retryCount || 0) + 1;
      if (config.__retryCount <= MAX_RETRIES) {
        await sleep(backoffDelay(config.__retryCount));
        return api(config);
      }
    }
    if (config && isTransient(error)) emit('server:unreachable');
    return Promise.reject(error);
  }
);

/** Wakes a sleeping backend without going through the auth interceptors. */
export function pingHealth({ timeout = 25_000 } = {}) {
  return axios.get(`${API_URL}/health`, { timeout, headers: { 'Cache-Control': 'no-cache' } });
}

/**
 * Probes /health until the API answers: up to `attempts` tries, each with its own timeout, separated
 * by exponential backoff with jitter. Resolves with the health payload or rejects after the last try.
 */
export async function waitForServer({ attempts = 5, timeout = 25_000, onAttempt } = {}) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    onAttempt?.(i + 1);
    try {
      const res = await pingHealth({ timeout });
      return res.data;
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) await sleep(backoffDelay(i + 1, 1500, 10_000) + 500);
    }
  }
  throw lastError;
}

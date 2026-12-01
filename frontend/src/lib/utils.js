import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNowStrict, isToday, isTomorrow, isYesterday } from 'date-fns';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes = 0) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function formatDate(value, pattern = 'd MMM yyyy') {
  if (!value) return '';
  return format(new Date(value), pattern);
}

export function relativeTime(value) {
  if (!value) return '';
  return `${formatDistanceToNowStrict(new Date(value))} ago`;
}

export function friendlyDay(value) {
  const d = new Date(value);
  if (isToday(d)) return 'Today';
  if (isTomorrow(d)) return 'Tomorrow';
  if (isYesterday(d)) return 'Yesterday';
  return format(d, 'EEE d MMM');
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Turns an Axios error into a sentence for a toast. */
export function getErrorMessage(error, fallback = 'Something went wrong. Try again.') {
  const apiMessage = error?.response?.data?.error?.message;
  if (apiMessage) return apiMessage;
  if (error?.code === 'ECONNABORTED') return 'The server took too long to respond. Try again.';
  if (error?.message === 'Network Error') return 'Cannot reach the server. Check your connection and try again.';
  return fallback;
}

/** Stable colour for a person's avatar based on their id/name. */
const AVATAR_HUES = [222, 258, 38, 168, 330, 200, 14, 280];
export function avatarHue(seed = '') {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_HUES[h % AVATAR_HUES.length];
}

import { useEffect, useState } from 'react';
import { connectRealtime, getSocket, isConnected, onConnectionChange } from '@/lib/realtime';

/** true while the real-time connection is up (chat falls back to polling when it isn't). */
export function useRealtimeStatus() {
  const [connected, setConnected] = useState(isConnected());
  useEffect(() => onConnectionChange((s) => setConnected(s === 'connected')), []);
  return connected;
}

/** Subscribes to a socket event for the lifetime of the component. */
export function useSocketEvent(event, handler) {
  useEffect(() => {
    const socket = getSocket() || connectRealtime();
    if (!socket) return undefined;
    socket.on(event, handler);
    return () => socket.off(event, handler);
  }, [event, handler]);
}

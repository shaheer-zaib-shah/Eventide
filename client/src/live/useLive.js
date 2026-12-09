// React hooks over liveClient.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { connectLive, liveStatus, FALLBACK_POLL_MS } from './liveClient';
import { liveApi } from '../api/eventsApi';

const getToken = async () => (await liveApi.token()).token;

// Follows `channels` and calls onMessage(type, data) for each live event.
// Returns 'connecting' | 'live' | 'paused' | 'off'.
export function useLive(channels, onMessage) {
  const [status, setStatus] = useState('connecting');
  const handler = useRef(onMessage);
  useEffect(() => {
    handler.current = onMessage;
  });
  const key = channels.filter(Boolean).join(',');
  useEffect(() => {
    if (!key) return undefined;
    return connectLive({ channels: key.split(','), getToken, onMessage: (type, data) => handler.current(type, data), onStatus: setStatus });
  }, [key]);
  return key ? status : 'off';
}

// Reloads when anything arrives on `channels`; while the stream is not live,
// reloads every 15 s instead (FR-LIVE-04).
export function useLiveRefresh(channels, reload, { types = null } = {}) {
  const status = useLive(channels, (type) => {
    if (!types || types.includes(type)) reload();
  });
  const live = status === 'live';
  useEffect(() => {
    if (live) return undefined;
    const timer = setInterval(reload, FALLBACK_POLL_MS);
    return () => clearInterval(timer);
  }, [live, reload]);
  return status;
}

// True while any live connection on the page has given up for now.
export function useLivePaused() {
  return useSyncExternalStore(liveStatus.subscribe, liveStatus.isPaused, () => false);
}

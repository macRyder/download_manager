import { eventsApi, getEventsUrl } from './api';

/**
 * One live connection to the server, shared by the whole app.
 *
 * Every connection needs a fresh single-use ticket, so EventSource's built-in
 * reconnect cannot be used: on any error the stream is closed and reopened here.
 */
const RETRY_MIN = 1000;
const RETRY_MAX = 30000;
const SILENCE_LIMIT = 50000; // the server sends a heartbeat every 20 s

const listeners = new Set();
const statusListeners = new Set();
let status = 'connecting'; // 'connecting' | 'live' | 'reconnecting'
let source = null;
let attempt = 0; // identifies the current connection; older ones are ignored
let retryDelay = RETRY_MIN;
let retryTimer = null;
let silenceTimer = null;

function setStatus(next) {
  if (status === next) return;
  status = next;
  statusListeners.forEach((fn) => fn());
}

function close() {
  attempt++;
  clearTimeout(retryTimer);
  clearTimeout(silenceTimer);
  source?.close();
  source = null;
}

function reconnect() {
  close();
  if (listeners.size === 0) return;
  setStatus('reconnecting');
  retryTimer = setTimeout(connect, retryDelay);
  retryDelay = Math.min(retryDelay * 2, RETRY_MAX);
}

function watchForSilence() {
  clearTimeout(silenceTimer);
  silenceTimer = setTimeout(reconnect, SILENCE_LIMIT);
}

async function connect() {
  close();
  const current = attempt;
  try {
    const ticket = await eventsApi.getTicket();
    if (current !== attempt) return;
    source = new EventSource(getEventsUrl(ticket));
  } catch {
    if (current === attempt) reconnect();
    return;
  }
  watchForSilence();
  source.onopen = () => {
    retryDelay = RETRY_MIN;
    watchForSilence();
    setStatus('live');
    // Events may have been missed while disconnected
    listeners.forEach((fn) => fn({ type: 'connected' }));
  };
  source.onmessage = (event) => {
    watchForSilence();
    const data = JSON.parse(event.data);
    if (data.type !== 'heartbeat') listeners.forEach((fn) => fn(data));
  };
  source.onerror = reconnect;
}

export function subscribe(listener) {
  listeners.add(listener);
  if (listeners.size === 1) {
    retryDelay = RETRY_MIN;
    connect();
  } else if (status === 'live') {
    queueMicrotask(() => listeners.has(listener) && listener({ type: 'connected' }));
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      close();
      setStatus('connecting');
    }
  };
}

export function subscribeStatus(listener) {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export const getStatus = () => status;

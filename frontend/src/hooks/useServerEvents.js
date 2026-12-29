import { useEffect, useRef, useSyncExternalStore } from 'react';
import { subscribe, subscribeStatus, getStatus } from '../services/events';

/**
 * Calls onEvent for each server event, plus { type: 'connected' } whenever the
 * connection (re)opens, which is the moment to reload data.
 */
export function useServerEvents(onEvent) {
  const callbackRef = useRef(onEvent);

  useEffect(() => {
    callbackRef.current = onEvent;
  });

  useEffect(() => subscribe((data) => callbackRef.current(data)), []);
}

/** 'connecting' | 'live' | 'reconnecting' */
export const useConnectionStatus = () => useSyncExternalStore(subscribeStatus, getStatus);

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isOnline, onConnection } from './connection.js';
import { load, mine, onChange, onSent } from './outbox.js';

export const useOnline = () => useSyncExternalStore(onConnection, isOnline);

// What this person has waiting, oldest first
export function useOutbox() {
  useEffect(() => { load(); }, []);
  return useSyncExternalStore(onChange, mine);
}

// Calls fn each time a waiting item has arrived
export function useSent(fn) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  useEffect(() => onSent((item) => latest.current(item)), []);
}

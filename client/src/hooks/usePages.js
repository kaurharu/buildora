// A long list, 50 at a time. path is the list's address with its filters; a new path starts again from the top.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';

const SIZE = 50;

export function usePages(path) {
  const [state, setState] = useState({ items: null, hasMore: false, loading: true, error: null });
  const newest = useRef(0); // answers to an older question (typing quickly) are ignored

  const load = useCallback(async (offset, before) => {
    const mine = ++newest.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const page = await api(`${path}${path.includes('?') ? '&' : '?'}limit=${SIZE}&offset=${offset}`);
      if (mine !== newest.current) return;
      const seen = new Set(before.map((i) => i.id)); // something added meanwhile moves the pages by one
      setState({ items: [...before, ...page.items.filter((i) => !seen.has(i.id))], hasMore: Boolean(page.hasMore), loading: false, error: null, page });
    } catch (error) {
      if (mine === newest.current) setState((s) => ({ ...s, loading: false, error }));
    }
  }, [path]);

  useEffect(() => {
    load(0, []);
    return () => { newest.current += 1; };
  }, [load]);

  return { ...state, loadMore: () => load(state.items.length, state.items) };
}

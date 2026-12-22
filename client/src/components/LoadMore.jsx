// The button under a long list (see hooks/usePages.js)
export default function LoadMore({ list }) {
  if (!list.items || !list.hasMore) return null;
  return (
    <button type="button" className="btn btn--secondary btn--block" disabled={list.loading} onClick={list.loadMore}>
      {list.loading ? 'Loading…' : 'Load more'}
    </button>
  );
}

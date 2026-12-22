// Long lists are sent one page at a time: ?limit=50&offset=100
const MAX_PAGE = 100;

export function pageOf(query, defaultLimit = 50) {
  const whole = (v) => (/^\d{1,7}$/.test(v ?? '') ? Number(v) : null);
  const limit = whole(query.limit);
  return { limit: limit ? Math.min(limit, MAX_PAGE) : defaultLimit, offset: whole(query.offset) ?? 0 };
}

// The queries ask for one row more than the page, which tells us if there is a next page without counting everything
export const nextPage = (rows, limit) => ({ rows: rows.slice(0, limit), hasMore: rows.length > limit });

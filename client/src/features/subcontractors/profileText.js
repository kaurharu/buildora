export const placeOf = (c) => [c.suburb, c.state].filter(Boolean).join(' ');
// "★ 4.3 (2 ratings)"
export const ratingText = (c) => `★ ${c.rating.toFixed(1)} (${c.ratingCount} ${c.ratingCount === 1 ? 'rating' : 'ratings'})`;
// "Painter, Plasterer · Nerang QLD · ★ 4.3 (2 ratings)"
export const profileLine = (c) => [c.trades.join(', '), placeOf(c), c.ratingCount > 0 && ratingText(c)].filter(Boolean).join(' · ');

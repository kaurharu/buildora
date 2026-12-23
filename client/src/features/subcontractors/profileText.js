export const placeOf = (c) => [c.suburb, c.state].filter(Boolean).join(' ');
// "Painter, Plasterer · Nerang QLD"
export const profileLine = (c) => [c.trades.join(', '), placeOf(c)].filter(Boolean).join(' · ');

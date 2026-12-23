// Whose data is it? On a shared phone, one person must never see or send another person's work.
export function owner() {
  try {
    const user = JSON.parse(localStorage.getItem('buildora.user'));
    if (!user?.tenant) return null;
    // Somebody can be on the team and a client of the same business: two sides, two sets of copies
    return `${user.tenant.id}:${user.id}${user.role === 'client' ? ':client' : ''}`;
  } catch {
    return null;
  }
}

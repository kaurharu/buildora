// Whose data is it? On a shared phone, one person must never see or send another person's work.
export function owner() {
  try {
    const user = JSON.parse(localStorage.getItem('buildora.user'));
    return user?.tenant ? `${user.tenant.id}:${user.id}` : null;
  } catch {
    return null;
  }
}

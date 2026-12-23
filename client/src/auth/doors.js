// Two public sign-in pages: one for the team, one for clients. This device remembers which one was used last,
// so a client who logs out, or whose session ends, comes back to the client page.
const DOOR_KEY = 'buildora.door';
export const LOGIN = '/login';
export const CLIENT_LOGIN = '/client-login';

export const rememberDoor = (user) => localStorage.setItem(DOOR_KEY, user.role === 'client' ? 'client' : 'team');
export const loginPath = () => (localStorage.getItem(DOOR_KEY) === 'client' ? CLIENT_LOGIN : LOGIN);

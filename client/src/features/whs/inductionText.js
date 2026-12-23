// Words and colours for site inductions (I4)
const STATES = { todo: ['pending', 'To do'], valid: ['active', 'Valid'], expiring: ['pending', 'Ends soon'], expired: ['expired', 'Expired'] };
export const stateChip = (state) => STATES[state];

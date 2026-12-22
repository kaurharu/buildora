// The GST rate in percent. A business that is not registered for GST must not charge it.
export const GST_RATE = 10;
export const gstRateFor = (gstRegistered) => (gstRegistered ? GST_RATE : 0);

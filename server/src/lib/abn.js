// Australian Business Number and Company Number checks (CR-03).
// Both have a check digit, so a typo is caught before it is saved.

// ABN: subtract 1 from the first digit, multiply each digit by its weight,
// and the total must divide by 89 (Australian Business Register rule)
const ABN_WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];

export function isValidAbn(value) {
  const abn = String(value ?? '').replace(/\s/g, '');
  if (!/^\d{11}$/.test(abn)) return false;
  const digits = abn.split('').map(Number);
  digits[0] -= 1;
  const total = digits.reduce((sum, d, i) => sum + d * ABN_WEIGHTS[i], 0);
  return total % 89 === 0;
}

// ACN: weights 8 down to 1 on the first 8 digits; the 9th digit is the check digit
export function isValidAcn(value) {
  const acn = String(value ?? '').replace(/\s/g, '');
  if (!/^\d{9}$/.test(acn)) return false;
  const digits = acn.split('').map(Number);
  const total = digits.slice(0, 8).reduce((sum, d, i) => sum + d * (8 - i), 0);
  const check = (10 - (total % 10)) % 10;
  return check === digits[8];
}

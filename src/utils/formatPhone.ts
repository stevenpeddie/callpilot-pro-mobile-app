/** Strip everything except digits, + and # * */
export function normalizePhone(input: string): string {
  return input.replace(/[^\d+#*]/g, '');
}

/** Country calling codes, longest first so "+880" wins over "+88". */
const COUNTRY_CODES = [
  '880', '971', '966', '974', '965', '973', '968', '972', '353', '351', '352', '354', '356', '357',
  '358', '359', '370', '371', '372', '380', '381', '385', '386', '420', '421', '852', '853', '886',
  '960', '961', '962', '963', '964', '977', '994', '995', '998', '233', '234', '254', '255', '256',
  '263', '212', '213', '216', '218', '220',
  '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44', '45', '46', '47',
  '48', '49', '51', '52', '53', '54', '55', '56', '57', '58', '60', '61', '62', '63', '64', '65',
  '66', '81', '82', '84', '86', '90', '91', '92', '93', '94', '95', '98',
  '1', '7',
];

/**
 * UK national number (digits after the leading 0 / +44) split the way
 * Ofcom numbers are written:
 *   7700 900456 · 20 7946 0958 · 121 816 1573 · 1632 960001 · 800 123 4567
 */
function formatUkNational(n: string): string | null {
  if (n.length < 9 || n.length > 10) return null;
  if (/^7\d{9}$/.test(n)) return `${n.slice(0, 4)} ${n.slice(4)}`;
  if (/^2\d{9}$/.test(n)) return `${n.slice(0, 2)} ${n.slice(2, 6)} ${n.slice(6)}`;
  if (/^1\d1\d{7}$/.test(n) || /^11\d{8}$/.test(n)) return `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  if (/^[358]\d{9}$/.test(n)) return `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
  if (/^1\d{8,9}$/.test(n)) return `${n.slice(0, 4)} ${n.slice(4)}`;
  return null;
}

/** Group a subscriber number: "1815553036" -> "1815 553 036"-ish, readable. */
function groupDigits(d: string): string {
  if (d.length <= 4) return d;
  if (d.length <= 7) return `${d.slice(0, d.length - 4)} ${d.slice(-4)}`;
  const head = d.slice(0, d.length - 7);
  return `${head} ${d.slice(-7, -4)} ${d.slice(-4)}`;
}

/**
 * Readable phone numbers:
 *   "07700900456"   -> "07700 900456"
 *   "+441218161573" -> "+44 121 816 1573"
 *   "+8801815553036" -> "+880 1815-553036"
 */
export function formatPhone(input: string): string {
  const raw = normalizePhone(input);
  if (!raw) return input;
  if (/[#*]/.test(raw) || raw.length < 6) return raw;

  // UK national format (leading 0).
  if (/^0\d{9,10}$/.test(raw)) {
    const n = formatUkNational(raw.slice(1));
    if (n) return `0${n}`;
  }

  const intl = raw.startsWith('+') ? raw.slice(1) : raw.startsWith('00') ? raw.slice(2) : null;
  if (intl && /^\d+$/.test(intl)) {
    const cc = COUNTRY_CODES.find((c) => intl.startsWith(c));
    if (cc) {
      const rest = cc === '44' ? intl.slice(cc.length).replace(/^0/, '') : intl.slice(cc.length);
      if (cc === '44') {
        const n = formatUkNational(rest);
        if (n) return `+44 ${n}`;
      }
      // Bangladesh mobile: +880 1815-553036
      if (cc === '880' && /^1\d{9}$/.test(rest)) return `+880 ${rest.slice(0, 4)}-${rest.slice(4)}`;
      // North America: +1 415 555 0132
      if (cc === '1' && rest.length === 10) return `+1 ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`;
      return `+${cc} ${groupDigits(rest)}`;
    }
  }
  return raw;
}

/**
 * Go-Live UK display: mobiles in national form, every other UK number in
 * international form. Non-UK numbers fall back to formatPhone.
 *   "+447700900456" -> "07700 900456"
 *   "01218161573"   -> "+44 121 816 1573"
 */
export function formatUk(input: string): string {
  const raw = normalizePhone(input);
  const national = raw.startsWith('+44')
    ? raw.slice(3).replace(/^0/, '')
    : raw.startsWith('0044')
      ? raw.slice(4)
      : /^0\d{9,10}$/.test(raw)
        ? raw.slice(1)
        : null;
  if (national) {
    const n = formatUkNational(national);
    if (n) return national.startsWith('7') ? `0${n}` : `+44 ${n}`;
  }
  return formatPhone(input);
}

export function isDiallable(input: string): boolean {
  const raw = normalizePhone(input).replace(/[#*]/g, '');
  return raw.replace(/\D/g, '').length >= 3;
}

/** Number sent to the transfer endpoint: digits, keeping a leading +. Empty when too short to dial. */
export function transferNumber(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length < 3) return '';
  return input.trim().startsWith('+') ? `+${digits}` : digits;
}

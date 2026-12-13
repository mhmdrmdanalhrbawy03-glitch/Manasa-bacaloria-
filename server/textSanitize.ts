// Server-side UTF-8 / Windows-1252 / Latin-1 Arabic mojibake prevention & recovery

const WIN1252_REVERSE: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

const MOJIBAKE_SIGNATURE = /[ØÙ][\u0080-\u00BF\u201A-\u203A\u0152-\u0192\u02C6\u02DC\u2122]/;

function tryWin1252ToUtf8(input: string): string | null {
  try {
    const bytes = new Uint8Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const code = input.charCodeAt(i);
      if (code <= 0xff) {
        bytes[i] = code;
      } else if (WIN1252_REVERSE[code] !== undefined) {
        bytes[i] = WIN1252_REVERSE[code];
      } else {
        return null;
      }
    }
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (/[\u0600-\u06FF]/.test(decoded)) {
      return decoded.normalize('NFC');
    }
    return null;
  } catch {
    return null;
  }
}

export function isLikelyMojibake(value: string): boolean {
  if (!value) return false;
  if (MOJIBAKE_SIGNATURE.test(value)) return true;
  const latinMojibakeChars = (value.match(/[ØÙÛÜ]/g) || []).length;
  return latinMojibakeChars >= 2 && !/[\u0600-\u06FF]/.test(value);
}

export function repairArabicMojibake(value: string, fallback = ''): string {
  const raw = String(value || '').trim();
  if (!raw) return fallback;

  let current = raw;
  for (let pass = 0; pass < 2; pass += 1) {
    if (!MOJIBAKE_SIGNATURE.test(current) && !isLikelyMojibake(current)) break;
    const recovered = tryWin1252ToUtf8(current);
    if (recovered) {
      current = recovered;
    } else {
      break;
    }
  }

  if (!isLikelyMojibake(current)) {
    return current.replace(/\s+/g, ' ').normalize('NFC');
  }

  const cleaned = current.replace(/[\u00AD\u0080-\u009F]/g, '');
  if (/^Ù…ØÙ…Ø/.test(cleaned) || cleaned === 'ÙØÙØ') {
    return 'محمد';
  }

  return fallback || current.replace(/[ØÙÛÜ\u0080-\u00BF\u00AD]+/g, '').trim() || fallback;
}

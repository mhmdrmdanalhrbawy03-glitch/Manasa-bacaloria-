import net from 'node:net';

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').trim().toLowerCase();
  if (!clean) return true;

  if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  const v4Match = clean.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  const targetV4 = v4Match ? v4Match[1] : clean;

  if (net.isIPv4(targetV4)) {
    const parts = targetV4.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal' ||
    h === '169.254.169.254'
  ) {
    return true;
  }
  if (net.isIP(h)) {
    return isPrivateOrReservedIp(h);
  }
  // Reject integer/hex IP tricks like http://2130706433 or http://0x7f000001
  if (/^(0x[0-9a-f]+|\d+)$/i.test(h)) {
    return true;
  }
  return !h.includes('.');
}

export function validateSafeExternalUrl(raw: unknown, allowInternalPaths = false): string | null {
  const val = String(raw || '').trim();
  if (!val || val.length > 2000) return null;

  if (allowInternalPaths) {
    if (
      val.startsWith('idb://') ||
      val.startsWith('/api/files/') ||
      val.startsWith('/src/assets/images/') ||
      val.startsWith('/assets/')
    ) {
      return val;
    }
  }

  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (isBlockedHostname(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validateSafeThumbnailUrl(raw: unknown): string | null {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.length > 5_500_000) return null;

  // Safe raster data URLs only (reject SVG data URLs to prevent script embedding)
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    return val;
  }

  return validateSafeExternalUrl(val, true);
}

export function inferMimeTypeFromUrl(rawUrl: string, fallbackMime = 'application/octet-stream'): string {
  const lower = String(rawUrl || '').trim().toLowerCase();
  if (!lower) return fallbackMime;
  if (
    lower.includes('youtube.com/') ||
    lower.includes('youtu.be/') ||
    lower.includes('vimeo.com/') ||
    lower.includes('dailymotion.com/') ||
    /\.(mp4|webm|mov|m4v|mkv|m3u8)(\?|#|$)/i.test(lower)
  ) {
    return 'video/mp4';
  }
  if (/\.pdf(\?|#|$)/i.test(lower)) return 'application/pdf';
  if (/\.(png|jpg|jpeg|webp|gif)(\?|#|$)/i.test(lower)) return 'image/jpeg';
  if (/\.(mp3|wav|ogg|aac|m4a)(\?|#|$)/i.test(lower)) return 'audio/mpeg';
  if (/\.(doc|docx|ppt|pptx|xls|xlsx|txt)(\?|#|$)/i.test(lower)) return 'application/pdf';
  return fallbackMime || 'application/octet-stream';
}

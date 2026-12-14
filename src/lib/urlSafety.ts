export function isBlockedLocalHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '169.254.169.254' ||
    h === 'metadata.google.internal' ||
    h === '::1' ||
    h === '0.0.0.0'
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return true;
  }
  if (/^(0x[0-9a-f]+|\d+)$/i.test(h)) {
    return true;
  }
  return false;
}

export function sanitizeHttpUrl(raw: unknown, allowInternal = false): string {
  const val = String(raw || '').trim();
  if (!val || val.length > 2000) return '';

  if (allowInternal) {
    if (
      val.startsWith('idb://') ||
      val.startsWith('/api/files/') ||
      val.startsWith('/src/assets/') ||
      val.startsWith('/assets/')
    ) {
      return val;
    }
  }

  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (parsed.username || parsed.password) {
      return '';
    }
    if (isBlockedLocalHost(parsed.hostname)) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function sanitizeMediaSrc(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.startsWith('blob:')) return val;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    return val;
  }
  return sanitizeHttpUrl(val, true);
}

export interface VideoEmbedInfo {
  kind: 'video' | 'iframe' | 'none';
  src: string;
}

export function getVideoEmbedInfo(rawUrl: string): VideoEmbedInfo {
  const val = String(rawUrl || '').trim();
  if (!val) return { kind: 'none', src: '' };
  if (val.startsWith('blob:') || val.startsWith('idb://') || val.startsWith('/api/')) {
    return { kind: 'video', src: val };
  }
  const safe = sanitizeHttpUrl(val, true);
  if (!safe) return { kind: 'none', src: '' };

  try {
    const u = new URL(safe);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();

    // YouTube
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${v}?rel=0&modestbranding=1` };
      }
      const embedMatch = u.pathname.match(/^\/(embed|shorts|live)\/([a-zA-Z0-9_-]{6,20})/);
      if (embedMatch) {
        return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${embedMatch[2]}?rel=0&modestbranding=1` };
      }
    }
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1` };
      }
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = u.pathname.match(/(\d{5,15})/);
      if (m) {
        return { kind: 'iframe', src: `https://player.vimeo.com/video/${m[1]}` };
      }
    }

    // Google Drive preview
    if (host === 'drive.google.com') {
      const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (m) {
        return { kind: 'iframe', src: `https://drive.google.com/file/d/${m[1]}/preview` };
      }
    }
  } catch {
    return { kind: 'none', src: '' };
  }

  return { kind: 'video', src: safe };
}

export function inferExternalMediaMeta(rawUrl: string): { mimeType: string; category: string } {
  const lower = String(rawUrl || '').trim().toLowerCase();
  if (
    lower.includes('youtube.com/') ||
    lower.includes('youtu.be/') ||
    lower.includes('vimeo.com/') ||
    /\.(mp4|webm|mov|m4v|mkv|m3u8)(\?|#|$)/i.test(lower)
  ) {
    return { mimeType: 'video/mp4', category: 'فيديوهات تعليمية' };
  }
  if (/\.pdf(\?|#|$)/i.test(lower)) {
    return { mimeType: 'application/pdf', category: 'ملخصات' };
  }
  if (/\.(png|jpg|jpeg|webp|gif)(\?|#|$)/i.test(lower)) {
    return { mimeType: 'image/jpeg', category: 'صور ورسوم' };
  }
  if (/\.(mp3|wav|ogg|aac|m4a)(\?|#|$)/i.test(lower)) {
    return { mimeType: 'audio/mpeg', category: 'صوتيات' };
  }
  return { mimeType: 'application/octet-stream', category: 'ملفات تعليمية' };
}

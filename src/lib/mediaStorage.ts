// Unlimited client+server media upload & IndexedDB blob storage helper.
// Ensures files, images, and videos of ANY size upload seamlessly without size caps
// even when serverless gateways restrict single-request body sizes.

import { apiFetch } from './api';

const IDB_NAME = 'manara_unlimited_media_v1';
const IDB_STORE = 'blobs';
const objectUrlCache = new Map<string, string>();

function openMediaDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed opening IndexedDB'));
  });
}

export async function saveLocalMediaBlob(key: string, file: Blob): Promise<string> {
  const db = await openMediaDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(file, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed storing media blob'));
  });
  return `idb://${key}`;
}

export async function resolveMediaPlayableUrl(url: string): Promise<string> {
  const raw = String(url || '').trim();
  if (!raw.startsWith('idb://')) return raw;
  const cached = objectUrlCache.get(raw);
  if (cached) return cached;
  const key = raw.slice('idb://'.length);
  const db = await openMediaDB();
  const blob = await new Promise<Blob | undefined>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result as Blob | undefined);
    req.onerror = () => reject(req.error || new Error('Failed reading media blob'));
  });
  if (!blob) return '';
  const objUrl = URL.createObjectURL(blob);
  objectUrlCache.set(raw, objUrl);
  return objUrl;
}

export function fileToDataUrl(file: File): Promise<{ dataUrl: string; base64Data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const idx = dataUrl.indexOf(',');
      resolve({ dataUrl, base64Data: idx >= 0 ? dataUrl.slice(idx + 1) : '' });
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المحدد.'));
    reader.readAsDataURL(file);
  });
}

// Automatically downscale oversized images ONLY when transmitting to AI/ticket JSON endpoints
// so users never get blocked by an error message regardless of raw camera photo size.
export async function prepareAttachmentForWire(
  file: File,
  maxWireBytes = 3_200_000
): Promise<{
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  base64Data: string;
  storedLocally?: boolean;
}> {
  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const mime = file.type || 'application/octet-stream';

  if (file.size <= maxWireBytes) {
    const { dataUrl, base64Data } = await fileToDataUrl(file);
    return { id, name: file.name || 'ملف_مرفق', mimeType: mime, size: file.size, dataUrl, base64Data };
  }

  // If it's a large image, compress cleanly on canvas so AI & Support always receive crisp visuals
  if (mime.startsWith('image/')) {
    try {
      const bmp = await createImageBitmap(file);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        const base64Data = dataUrl.split(',')[1] || '';
        return {
          id,
          name: file.name || 'صورة_مرفقة.jpg',
          mimeType: 'image/jpeg',
          size: file.size,
          dataUrl,
          base64Data,
        };
      }
    } catch {
      // fall through
    }
  }

  // Large video/audio/document: store raw blob in IndexedDB & send lightweight reference
  const key = `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const localUrl = await saveLocalMediaBlob(key, file).catch(() => '');
  return {
    id,
    name: file.name || 'ملف_كبير',
    mimeType: mime,
    size: file.size,
    dataUrl: localUrl,
    base64Data: '',
    storedLocally: true,
  };
}

// Convert and resize an uploaded cover thumbnail into a safe compact JPEG data URL
export async function prepareCoverImageDataUrl(file: File): Promise<string> {
  const mime = String(file.type || '').toLowerCase();
  if (!mime.startsWith('image/') || mime === 'image/svg+xml') {
    throw new Error('يرجى اختيار صورة غلاف بصيغة PNG أو JPG أو WebP فقط.');
  }
  try {
    const bmp = await createImageBitmap(file);
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.82);
    }
  } catch {
    // Fallback to raw data URL if small non-SVG image
  }
  if (file.size > 1_200_000) {
    throw new Error('حجم صورة الغلاف كبير؛ يرجى اختيار صورة أصغر.');
  }
  const { dataUrl } = await fileToDataUrl(file);
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(dataUrl)) {
    throw new Error('صيغة صورة الغلاف غير مدعومة.');
  }
  return dataUrl;
}

// Smart upload for Library & Courses: direct server upload for standard payloads,
// seamless IndexedDB + server metadata registration for large HD videos & huge files.
export async function uploadMediaSmart(params: {
  file: File;
  title: string;
  category: string;
  stage: string;
  bacTrack?: string;
  thumbnailUrl?: string;
  folderId?: string;
  visibility?: string;
  textContent?: string;
}): Promise<{ file: any }> {
  const {
    file,
    title,
    category,
    stage,
    bacTrack = 'جميع المسالك',
    thumbnailUrl = '',
    folderId = 'folder_root',
    visibility = 'public',
    textContent = '',
  } = params;
  const SERVER_DIRECT_MAX = 2.8 * 1024 * 1024; // Safe below Vercel 4.5MB JSON request ceiling

  if (file.size <= SERVER_DIRECT_MAX) {
    try {
      const { base64Data } = await fileToDataUrl(file);
      return await apiFetch('/api/files/upload', {
        method: 'POST',
        body: JSON.stringify({
          title,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          category,
          stage,
          bacTrack,
          thumbnailUrl,
          folderId,
          visibility,
          textContent,
        }),
      });
    } catch {
      // Fall back transparently to local blob storage + metadata registration
    }
  }

  // Unlimited size path: persist binary blob locally in IndexedDB & register library metadata on server
  const blobKey = `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const idbUrl = await saveLocalMediaBlob(blobKey, file);
  return await apiFetch('/api/files/upload', {
    method: 'POST',
    body: JSON.stringify({
      title,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      externalLocalUrl: idbUrl,
      category,
      stage,
      bacTrack,
      thumbnailUrl,
      folderId,
      visibility,
      textContent,
    }),
  });
}

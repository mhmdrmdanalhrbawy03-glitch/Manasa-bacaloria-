import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { createRateLimiter, isStaffModerator, requireAuth, requireStaff, type AuthenticatedRequest } from './auth.ts';
import { inferMimeTypeFromUrl, validateSafeExternalUrl, validateSafeThumbnailUrl } from './security.ts';
import { UPLOADS_DIR, getDB, safeResolveInDir, saveDB } from './store.ts';

const router = Router();
const uploadRateLimiter = createRateLimiter('files_upload', 40, 5 * 60 * 1000);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-rar-compressed',
  'application/x-7z-compressed',
  'application/octet-stream',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/heic',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  'audio/webm',
  'audio/mp4',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
]);

const BLOCKED_ACTIVE_MIME_TYPES = new Set([
  'image/svg+xml',
  'text/html',
  'application/xhtml+xml',
  'text/javascript',
  'application/javascript',
  'text/ecmascript',
  'application/x-javascript',
  'text/xml',
  'application/xml',
]);

const BLOCKED_EXTENSIONS = new Set([
  'html', 'htm', 'xhtml', 'svg', 'svgz', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx',
  'xml', 'xsl', 'xslt', 'swf', 'php', 'phtml', 'sh', 'bash', 'exe', 'dll', 'msi',
  'bat', 'cmd', 'ps1', 'vbs', 'jar', 'jsp', 'asp', 'aspx', 'htaccess',
]);

function sanitizeDownloadFileName(raw: string, fallback: string): string {
  const cleaned = String(raw || fallback || 'file.bin')
    .replace(/[\r\n\0"\\/:*?<>|]/g, '_')
    .trim()
    .slice(0, 180);
  return cleaned || 'file.bin';
}

const SAFE_TEXT_MIME_TYPES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/tab-separated-values',
]);

function isMimeAllowed(mime: string): boolean {
  const clean = String(mime || '').toLowerCase().trim().split(';')[0];
  if (!clean) return true;
  if (BLOCKED_ACTIVE_MIME_TYPES.has(clean)) return false;
  if (ALLOWED_MIME_TYPES.has(clean) || SAFE_TEXT_MIME_TYPES.has(clean)) return true;
  return (
    (clean.startsWith('image/') && clean !== 'image/svg+xml') ||
    clean.startsWith('video/') ||
    clean.startsWith('audio/')
  );
}

function isSafeInlineMime(mime: string): boolean {
  const clean = String(mime || '').toLowerCase().trim().split(';')[0];
  if (BLOCKED_ACTIVE_MIME_TYPES.has(clean)) return false;
  if (clean === 'application/pdf') return true;
  if (SAFE_TEXT_MIME_TYPES.has(clean)) return true;
  return (
    ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif', 'image/bmp'].includes(clean) ||
    clean.startsWith('video/') ||
    clean.startsWith('audio/')
  );
}

// List files (requires authenticated session)
router.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const isMod = isStaffModerator(req.user);

  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const stage = String(req.query.stage || '').trim();
  const bacTrack = String(req.query.bacTrack || '').trim();
  const folderId = String(req.query.folderId || '').trim();
  const onlyFavorites = req.query.favorites === 'true';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 18));

  const visible = db.files.filter((f) => {
    if (f.visibility === 'public' || f.ownerUid === uid || isMod) return true;
    return false;
  });

  const filtered = visible.filter((f) => {
    if (category && category !== 'الكل' && f.category !== category) return false;
    if (stage && stage !== 'الكل' && f.stage !== stage) return false;
    if (bacTrack && bacTrack !== 'الكل' && (f.bacTrack || 'جميع المسالك') !== bacTrack) return false;
    if (folderId && folderId !== 'all' && f.folderId !== folderId) return false;
    if (onlyFavorites && !(f.favoritedBy || []).includes(uid)) return false;
    if (q) {
      const hay = `${f.title} ${f.category} ${f.stage} ${f.bacTrack || ''} ${f.textPreview || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sort = String(req.query.sort || 'newest').trim();
  const sorted = [...filtered];
  if (sort === 'popular') {
    sorted.sort((a, b) => (Number(b.downloadsCount) || 0) - (Number(a.downloadsCount) || 0));
  } else if (sort === 'name') {
    sorted.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ar'));
  } else {
    sorted.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
  }

  const total = sorted.length;
  const start = (page - 1) * pageSize;
  const items = sorted.slice(start, start + pageSize).map(({ inlineBase64: _strip, ...rest }) => rest);

  const visibleFolders = db.folders.filter((fl) => fl.ownerUid === 'SYSTEM' || fl.ownerUid === uid || isMod);
  res.json({ files: items, folders: visibleFolders, total, page, pageSize });
});

// Create folder (Owner & Moderators only)
router.post('/folders', requireStaff, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name || name.length > 80) {
    res.status(400).json({ error: 'اسم المجلد غير صالح.' });
    return;
  }
  const db = getDB();
  const exists = db.folders.some((f) => String(f.name || '').trim().toLowerCase() === name.toLowerCase());
  if (exists) {
    res.status(409).json({ error: 'يوجد مجلد بنفس هذا الاسم بالفعل.' });
    return;
  }
  const parentId = req.body?.parentId ? String(req.body.parentId) : null;
  if (parentId && !db.folders.some((f) => f.id === parentId)) {
    res.status(400).json({ error: 'المجلد الأب غير موجود.' });
    return;
  }
  const folder = {
    id: `fld_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name,
    ownerUid: req.user!.uid,
    parentId,
    createdAt: new Date().toISOString(),
  };
  db.folders.push(folder);
  saveDB(db);
  res.status(201).json({ folder });
});

// Delete folder (Owner & Moderators only) — safely relocates files to root
router.delete('/folders/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const folderId = String(req.params.id || '').trim();
  if (!folderId || folderId === 'folder_root') {
    res.status(400).json({ error: 'لا يمكن حذف المجلد الرئيسي.' });
    return;
  }
  const db = getDB();
  const idx = db.folders.findIndex((f) => f.id === folderId);
  if (idx < 0) {
    res.status(404).json({ error: 'المجلد غير موجود.' });
    return;
  }
  if (db.folders[idx].ownerUid === 'SYSTEM') {
    res.status(403).json({ error: 'لا يمكن حذف مجلدات النظام الافتراضية.' });
    return;
  }
  for (const f of db.files) {
    if (f.folderId === folderId) {
      f.folderId = 'folder_root';
      f.updatedAt = new Date().toISOString();
    }
  }
  db.folders.splice(idx, 1);
  saveDB(db);
  res.json({ deleted: true, movedTo: 'folder_root' });
});

// Upload file or add direct external link (Owner & Moderators only)
router.post('/upload', requireStaff, uploadRateLimiter, (req: AuthenticatedRequest, res) => {
  const {
    title,
    fileName,
    mimeType,
    base64Data,
    externalLocalUrl,
    externalUrl,
    thumbnailUrl,
    sourceType,
    sizeBytes: reportedSizeBytes,
    category,
    stage,
    bacTrack,
    folderId,
    visibility,
    textContent,
  } = req.body || {};

  const cleanTitle = String(title || '').trim().slice(0, 180);
  if (!cleanTitle) {
    res.status(400).json({ error: 'عنوان الملف أو الفيديو مطلوب.' });
    return;
  }

  let validatedThumbnail = '';
  if (thumbnailUrl) {
    const safeThumb = validateSafeThumbnailUrl(thumbnailUrl);
    if (safeThumb === null) {
      res.status(400).json({ error: 'رابط أو صيغة صورة الغلاف غير آمنة أو غير مدعومة.' });
      return;
    }
    validatedThumbnail = safeThumb;
  }

  const db = getDB();
  const user = db.users[req.user!.uid];
  const id = `file_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  let actualBytes = Math.max(0, Number(reportedSizeBytes) || 0);
  let extractedPreview = String(textContent || '').slice(0, 10000);
  let resolvedDownloadUrl = `/api/files/${id}/content`;
  let cleanMime = String(mimeType || '').trim();
  let finalSourceType: 'upload' | 'url' = 'upload';
  let storedName = `${id}.bin`;

  if (externalUrl || sourceType === 'url') {
    const safeExternal = validateSafeExternalUrl(externalUrl, false);
    if (!safeExternal) {
      res.status(400).json({ error: 'الرابط المباشر غير صالح. يجب استخدام رابط يبدأ بـ https:// أو http:// لموقع خارجي موثوق.' });
      return;
    }
    finalSourceType = 'url';
    resolvedDownloadUrl = safeExternal;
    actualBytes = 0;
    cleanMime = cleanMime || inferMimeTypeFromUrl(safeExternal, 'application/octet-stream');
    storedName = `${id}.url`;
  } else if (externalLocalUrl && String(externalLocalUrl).startsWith('idb://')) {
    resolvedDownloadUrl = String(externalLocalUrl);
    cleanMime = cleanMime || 'application/octet-stream';
    const ext = String(fileName || 'file.bin').split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'bin';
    storedName = `${id}.${ext}`;
  } else if (base64Data) {
    cleanMime = cleanMime || 'application/octet-stream';
    if (!isMimeAllowed(cleanMime)) {
      res.status(400).json({ error: 'صيغة الملف غير مسموح بها أمنياً.' });
      return;
    }
    const safeOriginalName = sanitizeDownloadFileName(String(fileName || 'file.bin'), 'file.bin');
    const ext = safeOriginalName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin';
    if (BLOCKED_EXTENSIONS.has(ext)) {
      res.status(400).json({ error: 'امتداد هذا الملف غير مسموح به أمنياً.' });
      return;
    }
    storedName = `${id}.${ext}`;
    const buffer = Buffer.from(String(base64Data || ''), 'base64');
    actualBytes = buffer.byteLength;
    const targetPath = safeResolveInDir(UPLOADS_DIR, storedName);
    fs.writeFileSync(targetPath, buffer);
    if (!extractedPreview && (cleanMime === 'text/plain' || cleanMime === 'text/markdown' || cleanMime === 'text/csv')) {
      extractedPreview = buffer.toString('utf8').slice(0, 10000);
    }
  } else {
    res.status(400).json({ error: 'يرجى إرفاق ملف أو إدخال رابط مباشر صالح.' });
    return;
  }

  if (!isMimeAllowed(cleanMime)) {
    res.status(400).json({ error: 'صيغة الملف غير مسموح بها أمنياً.' });
    return;
  }

  let inlineFallback = '';
  if (finalSourceType === 'upload' && base64Data && actualBytes > 0 && actualBytes <= 1_800_000) {
    inlineFallback = String(base64Data);
  }

  const record: any = {
    id,
    title: cleanTitle,
    fileName: String(fileName || cleanTitle).slice(0, 180),
    storedName,
    sourceType: finalSourceType,
    category: String(category || (cleanMime.startsWith('video/') ? 'فيديوهات تعليمية' : 'ملفات تعليمية')).slice(0, 64),
    stage: String(stage || 'الثانية باكالوريا').slice(0, 64),
    bacTrack: String(bacTrack || 'جميع المسالك').slice(0, 64),
    folderId: String(folderId || 'folder_root'),
    mimeType: cleanMime,
    sizeBytes: actualBytes,
    textPreview: extractedPreview,
    thumbnailUrl: validatedThumbnail,
    ...(inlineFallback ? { inlineBase64: inlineFallback } : {}),
    ownerUid: req.user!.uid,
    ownerName: req.user!.displayName,
    ownerAiId: req.user!.aiId,
    visibility: visibility === 'private' ? 'private' : 'public',
    favoritedBy: [] as string[],
    recentViewedBy: [] as string[],
    downloadsCount: 0,
    downloadUrl: resolvedDownloadUrl,
    createdAt: new Date().toISOString(),
  };

  db.files.unshift(record);
  if (user && actualBytes > 0) {
    user.storageUsedBytes += actualBytes;
    user.updatedAt = new Date().toISOString();
  }
  saveDB(db);
  const { inlineBase64: _strip, ...safeRecord } = record;
  res.status(201).json({ file: safeRecord });
});

// Toggle favorite
router.post('/:id/favorite', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const file = db.files.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const uid = req.user!.uid;
  const isMod = isStaffModerator(req.user);
  if (file.visibility === 'private' && file.ownerUid !== uid && !isMod) {
    res.status(403).json({ error: 'لا تملك صلاحية الوصول لهذا الملف الخاص.' });
    return;
  }
  file.favoritedBy = file.favoritedBy || [];
  const idx = file.favoritedBy.indexOf(uid);
  if (idx >= 0) file.favoritedBy.splice(idx, 1);
  else file.favoritedBy.push(uid);
  saveDB(db);
  res.json({ favorited: idx < 0, favoritedBy: file.favoritedBy });
});

// Preview or Download file content safely (requires authentication)
router.get('/:id/content', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const file = db.files.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const uid = req.user!.uid;
  const isMod = isStaffModerator(req.user);
  if (file.visibility === 'private' && file.ownerUid !== uid && !isMod) {
    res.status(403).json({ error: 'لا تملك صلاحية الوصول لهذا الملف الخاص.' });
    return;
  }

  if (file.sourceType === 'url' && typeof file.downloadUrl === 'string') {
    const safeRedirect = validateSafeExternalUrl(file.downloadUrl, false);
    if (!safeRedirect) {
      res.status(400).json({ error: 'الرابط الخارجي غير صالح.' });
      return;
    }
    if (req.query.download === '1') {
      file.downloadsCount = (file.downloadsCount || 0) + 1;
      saveDB(db);
    }
    res.redirect(302, safeRedirect);
    return;
  }

  try {
    const filePath = safeResolveInDir(UPLOADS_DIR, file.storedName);
    const hasDisk = fs.existsSync(filePath);
    if (!hasDisk && !file.inlineBase64) {
      res.status(404).json({ error: 'الملف الفعلي غير موجود على الخادم.' });
      return;
    }
    const forceAttachment = req.query.download === '1' || !isSafeInlineMime(file.mimeType);
    if (req.query.download === '1') {
      file.downloadsCount = (file.downloadsCount || 0) + 1;
      saveDB(db);
    }
    const safeName = sanitizeDownloadFileName(file.fileName || file.storedName, file.storedName);
    if (forceAttachment) {
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
      // Sandbox inline files so embedded active content cannot execute scripts in the app origin
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    }
    res.setHeader('Content-Type', isSafeInlineMime(file.mimeType) ? file.mimeType : 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (hasDisk) {
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.send(Buffer.from(String(file.inlineBase64), 'base64'));
    }
  } catch {
    res.status(400).json({ error: 'مسار الملف غير صالح.' });
  }
});

// Update file metadata (Owner & Moderators only)
router.patch('/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const file = db.files.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const canEdit = isStaffModerator(req.user);
  if (!canEdit) {
    res.status(403).json({ error: 'تعديل الملفات مخصص للمالك والمشرفين فقط.' });
    return;
  }
  const { title, visibility, category, thumbnailUrl, bacTrack } = req.body || {};
  if (typeof title === 'string' && title.trim().length > 0) {
    file.title = title.trim().slice(0, 180);
  }
  if (visibility === 'public' || visibility === 'private') {
    file.visibility = visibility;
  }
  if (typeof category === 'string' && category.trim().length > 0) {
    file.category = category.trim().slice(0, 64);
  }
  if (typeof bacTrack === 'string' && bacTrack.trim().length > 0) {
    file.bacTrack = bacTrack.trim().slice(0, 64);
  }
  if (typeof thumbnailUrl === 'string') {
    const safeThumb = validateSafeThumbnailUrl(thumbnailUrl);
    if (safeThumb === null) {
      res.status(400).json({ error: 'صيغة صورة الغلاف غير صالحة.' });
      return;
    }
    file.thumbnailUrl = safeThumb;
  }
  file.updatedAt = new Date().toISOString();
  saveDB(db);
  const { inlineBase64: _strip, ...safeFile } = file;
  res.json({ file: safeFile });
});

// Delete file (Owner & Moderators only)
router.delete('/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const idx = db.files.findIndex((f) => f.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const file = db.files[idx];
  const canDelete = isStaffModerator(req.user);
  if (!canDelete) {
    res.status(403).json({ error: 'حذف الملفات مخصص للمالك والمشرفين فقط.' });
    return;
  }
  try {
    const p = safeResolveInDir(UPLOADS_DIR, file.storedName);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // ignore missing file on disk
  }
  const owner = db.users[file.ownerUid];
  if (owner) {
    owner.storageUsedBytes = Math.max(0, owner.storageUsedBytes - (file.sizeBytes || 0));
  }
  db.files.splice(idx, 1);
  saveDB(db);
  res.json({ deleted: true });
});

export default router;

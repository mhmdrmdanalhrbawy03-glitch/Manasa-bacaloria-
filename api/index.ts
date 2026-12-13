import { createApiApp } from '../server/api-app.ts';

const app = createApiApp();

export const config = {
  api: {
    bodyParser: false,
  },
};

export default function handler(req: any, res: any) {
  const rawUrl = String(req.url || '/');
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const vpath = parsed.searchParams.get('__vpath');
    if (vpath !== null) {
      parsed.searchParams.delete('__vpath');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${vpath}${qs ? `?${qs}` : ''}`;
      req.originalUrl = req.url;
    } else if (!rawUrl.startsWith('/api/')) {
      req.url = `/api${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
      req.originalUrl = req.url;
    }
  } catch {
    // keep original req.url on malformed input
  }
  return app(req, res);
}

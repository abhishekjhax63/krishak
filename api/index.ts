import type { IncomingMessage, ServerResponse } from 'node:http';

type ExpressApp = (req: unknown, res: unknown) => void;

let appPromise: Promise<ExpressApp> | null = null;

/**
 * Loads the KRISHAK Express app lazily so any module-initialisation failure is
 * observable at request time (rather than crashing the whole function before we
 * can report it).
 */
async function loadApp(): Promise<ExpressApp> {
  if (!appPromise) {
    appPromise = (async () => {
      const mod = (await import('../server.ts')) as unknown as {
        createApp: () => Promise<ExpressApp>;
      };
      return mod.createApp();
    })();
  }
  return appPromise;
}

/**
 * Vercel serverless entry point for the KRISHAK backend. Every `/api/*` request
 * is rewritten here (see `vercel.json`) and dispatched to the shared Express app.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const app = await loadApp();

    // Vercel's Node runtime can pre-parse JSON/urlencoded bodies and attach them
    // as `req.body`, consuming the stream. Express's `express.json()` must be
    // told the body is already parsed or POST routes would read an empty stream.
    const looseReq = req as IncomingMessage & { body?: unknown; _body?: boolean };
    if (
      looseReq.body !== undefined &&
      looseReq.body !== null &&
      typeof looseReq.body === 'object' &&
      !Buffer.isBuffer(looseReq.body)
    ) {
      looseReq._body = true;
    }

    app(req, res);
  } catch (err) {
    const e = err as Error;
    const detail = [e?.name, e?.message].filter(Boolean).join(': ');
    // eslint-disable-next-line no-console
    console.error('[KRISHAK API] boot error:', e?.stack || detail);
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end(
      `KRISHAK_API_BOOT_ERROR\n${detail}\n\n${(e?.stack || '').split('\n').slice(0, 14).join('\n')}`,
    );
  }
}

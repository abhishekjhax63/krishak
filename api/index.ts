import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server.ts';

/**
 * Vercel serverless entry point for the KRISHAK backend.
 *
 * Every `/api/*` request is rewritten to this function (see `vercel.json`) and
 * dispatched to the exact same Express router that the long-lived Node server
 * (`server.ts`) uses, so production and local development share one
 * implementation and no route is ever duplicated.
 *
 * The app is created once per warm instance and reused across invocations.
 */
const appPromise = createApp();

export default async function handler(
  req: IncomingMessage & { body?: unknown; _body?: boolean },
  res: ServerResponse,
): Promise<void> {
  const app = await appPromise;

  // Vercel's Node runtime can pre-parse JSON/urlencoded bodies and attach them
  // as `req.body`, consuming the underlying stream. Express's `express.json()`
  // must be told the body is already parsed, otherwise it would read an empty
  // stream and every POST route would break in production.
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req._body = true;
  }

  // An Express app instance is itself a valid `(req, res)` request handler.
  (app as unknown as (request: IncomingMessage, response: ServerResponse) => void)(req, res);
}

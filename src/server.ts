/**
 * HTTP server for the Skill engine.
 *
 * Used by the Android app over the local network and by the web console.
 * Start with: npm run server (after npm run build).
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { handleApiRequest } from './api/protocol.js';
import { CONSOLE_HTML } from './api/console.js';
import { AIVideoStudioSkills } from './manager.js';
import { createDemoProject } from './demo.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';
const WORKSPACE = resolve(process.env.AIVS_WORKSPACE ?? '.aivs');

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > 20 * 1024 * 1024) throw new Error('Request body is too large (max 20 MB).');
    chunks.push(buffer);
  }
  if (chunks.length === 0) return undefined;
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim().length === 0) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Request body must be valid JSON.');
  }
}

function send(response: ServerResponse, status: number, payload: unknown): void {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': typeof payload === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'cache-control': 'no-store',
  });
  response.end(body);
}

async function main(): Promise<void> {
  const manager = await AIVideoStudioSkills.create({
    project: createDemoProject(),
    baseDir: WORKSPACE,
    journalPath: resolve(WORKSPACE, 'journal.jsonl'),
  });

  const server = createServer((request, response) => {
    void (async () => {
      if (request.method === 'OPTIONS') {
        send(response, 204, '');
        return;
      }
      const url = request.url ?? '/';
      if (request.method === 'GET' && (url === '/' || url === '/index.html')) {
        send(response, 200, CONSOLE_HTML);
        return;
      }
      try {
        const body = request.method === 'POST' ? await readBody(request) : undefined;
        const result = await handleApiRequest(manager, request.method ?? 'GET', url, body);
        send(response, result.status, result.body);
      } catch (error) {
        send(response, 400, {
          ok: false,
          status: 'bad_request',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })();
  });

  server.listen(PORT, HOST, () => {
    console.log(`AIVideoStudio Skills API listening on http://${HOST}:${PORT}`);
    console.log(`Workspace: ${WORKSPACE}`);
    console.log(`Skills: ${manager.listSkills().length}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

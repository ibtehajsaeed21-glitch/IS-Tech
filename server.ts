import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/appFactory.ts';
import { hasValidSheetsCredentials, isSheetsEnvConfigured, SheetsStore } from './server/sheetsStore.ts';
import type { DataStore } from './server/store.ts';

let activeStore: DataStore | null = null;
let storePromise: Promise<DataStore> | null = null;

async function resolveLocalStore(): Promise<DataStore> {
  if (activeStore) return activeStore;
  if (storePromise) return storePromise;

  storePromise = (async () => {
    if (hasValidSheetsCredentials()) {
      try {
        const sheetsStore = new SheetsStore();
        await sheetsStore.init();
        activeStore = sheetsStore;
        console.log('[IS Tech] Connected to Google Sheets database.');
        return activeStore;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[IS Tech] Google Sheets connection failed during server startup (${msg}); falling back to local SQLite dev database.`);
      }
    } else if (isSheetsEnvConfigured()) {
      console.warn('[IS Tech] GOOGLE_SERVICE_ACCOUNT_JSON is incomplete (missing client_email or private_key); falling back to local SQLite dev database.');
    }

    const { SqliteStore } = await import('./server/sqliteStore.ts');
    const sqliteStore = new SqliteStore();
    await sqliteStore.init();
    activeStore = sqliteStore;
    console.log('[IS Tech] Running local SQLite dev database.');
    return activeStore;
  })();

  return storePromise;
}

async function startServer() {
  const app = createApiApp(() => resolveLocalStore());
  await resolveLocalStore();

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distPath)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IS Tech server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start IS Tech server:', err);
  process.exit(1);
});

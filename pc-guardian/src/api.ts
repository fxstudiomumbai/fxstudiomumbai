import type { Api } from './types';
import { createDemoApi } from './demo';

export function createLiveApi(url: string, token: string): Api {
  const base = url.replace(/\/+$/, '');

  async function req<T>(path: string, body?: unknown): Promise<T> {
    if (base !== 'http://127.0.0.1:8765' || location.origin !== base || !token) {
      throw new Error('Open the local agent URL and enter the session token');
    }
    const res = await fetch(base + path, {
      mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store',
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Token': token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let msg = res.statusText || `HTTP ${res.status}`;
      try {
        msg = (await res.json()).error || msg;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    return res.json() as Promise<T>;
  }

  const q = (o: Record<string, string | number>) =>
    '?' + Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

  return {
    mode: 'live',
    status: () => req('/api/status'),
    processes: () => req('/api/processes'),
    kill: (pids, force = false) => req('/api/kill', { pids, force }),
    largeFiles: (path, minMB, limit) => req('/api/large-files' + q({ path, min_mb: minMB, limit })),
    folders: (path) => req('/api/folders' + q({ path })),
    duplicates: (path, minMB) => req('/api/duplicates' + q({ path, min_mb: minMB })),
    deleteFiles: (paths) => req('/api/delete', { paths }),
    junk: () => req('/api/junk'),
    clean: (ids) => req('/api/clean', { ids }),
    startup: () => req('/api/startup'),
    disableStartup: async (id) => {
      await req('/api/startup/disable', { id });
    },
    advanced: () => req('/api/advanced'),
    runAdvanced: (id) => req('/api/advanced/run', { id }),
  };
}

export async function testConnection(url: string, token: string): Promise<void> {
  await createLiveApi(url, token).status();
}

export { createDemoApi };

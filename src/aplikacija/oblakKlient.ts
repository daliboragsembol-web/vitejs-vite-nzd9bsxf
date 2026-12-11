import type { RemotePayload } from './vidoviIRuti';

const CLOUD_BIN_URL = 'https://api.jsonbin.io/v3/b/6b15ee8575de94618d47ee94';
const CLOUD_API_KEY =
  '$2a$10$.0LxgnbjkqGLLKbEkbk0GONAeIo2NnTg/bQK.f8FwKe8ZFtTr4r/m';

function kreirajZaglavja(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (CLOUD_API_KEY) {
    headers['X-Master-Key'] = CLOUD_API_KEY;
  }
  return headers;
}

export function imaKonfiguriranOblakLink(): boolean {
  return Boolean(CLOUD_BIN_URL);
}

export async function fetchFromCloud(): Promise<RemotePayload | null> {
  if (!CLOUD_BIN_URL) return null;

  const res = await fetch(CLOUD_BIN_URL, {
    method: 'GET',
    headers: kreirajZaglavja(),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const json = await res.json();
  const record = json?.record ?? json;

  return {
    stores: Array.isArray(record?.stores) ? record.stores : [],
    users: Array.isArray(record?.users) ? record.users : [],
    driverRoutes: Array.isArray(record?.driverRoutes)
      ? record.driverRoutes
      : [],
    commNotes: Array.isArray(record?.commNotes) ? record.commNotes : [],
    activityLogs: Array.isArray(record?.activityLogs)
      ? record.activityLogs
      : [],
    requiredUpdateToken:
      typeof record?.requiredUpdateToken === 'string'
        ? record.requiredUpdateToken
        : '',
    adminPassword:
      typeof record?.adminPassword === 'string' && record.adminPassword.trim()
        ? record.adminPassword.trim()
        : '',
    updatedAt: typeof record?.updatedAt === 'number' ? record.updatedAt : 0,
  };
}

export async function saveToCloud(payload: RemotePayload): Promise<void> {
  if (!CLOUD_BIN_URL) return;

  const res = await fetch(CLOUD_BIN_URL, {
    method: 'PUT',
    headers: kreirajZaglavja(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
}

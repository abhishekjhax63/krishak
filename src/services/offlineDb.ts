import { openDB, type IDBPDatabase } from 'idb';

export interface OfflineActionItem {
  id: string;
  type: 'CREATE_OBSERVATION' | 'SAVE_SCENARIO' | 'MARK_ALERT_READ' | 'SAVE_FARM';
  payload: Record<string, unknown>;
  createdAt: string;
}

const DB_NAME = 'krishak-offline-v1';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getOfflineDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
        if (!db.objectStoreNames.contains('weather')) {
          db.createObjectStore('weather');
        }
        if (!db.objectStoreNames.contains('queue')) {
          db.createObjectStore('queue', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveCachedState<T>(key: string, value: T): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.put('kv', { value, savedAt: new Date().toISOString() }, key);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function loadCachedState<T>(key: string): Promise<{ value: T; savedAt: string } | null> {
  try {
    const db = await getOfflineDb();
    const record = await db.get('kv', key);
    return record ?? null;
  } catch {
    return null;
  }
}

export async function saveWeatherCache(farmId: string, snapshot: unknown): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.put('weather', snapshot, farmId);
  } catch {
    // Ignore
  }
}

export async function loadWeatherCache<T>(farmId: string): Promise<T | null> {
  try {
    const db = await getOfflineDb();
    const record = await db.get('weather', farmId);
    return record ?? null;
  } catch {
    return null;
  }
}

export async function enqueueOfflineAction(item: OfflineActionItem): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.put('queue', item);
  } catch {
    // Ignore
  }
}

export async function listOfflineActions(): Promise<OfflineActionItem[]> {
  try {
    const db = await getOfflineDb();
    return await db.getAll('queue');
  } catch {
    return [];
  }
}

export async function clearOfflineAction(id: string): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.delete('queue', id);
  } catch {
    // Ignore
  }
}

const DB_NAME = 'adtec_kuantan_omr_media_v1';
const STORE_NAME = 'paper_images';

export interface StoredPaperMedia {
  paperId: string;
  annotatedImageDataUrl: string;
  nameCropDataUrl?: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'paperId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function savePaperMedia(media: StoredPaperMedia): Promise<void> {
  if (typeof indexedDB === 'undefined' || !media.annotatedImageDataUrl) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(media);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback gracefully if IndexedDB is blocked in private mode
  }
}

export async function getPaperMedia(paperId: string): Promise<StoredPaperMedia | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDb();
    return await new Promise<StoredPaperMedia | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(paperId);
      req.onsuccess = () => resolve((req.result as StoredPaperMedia) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getAllPaperMediaMap(): Promise<Map<string, StoredPaperMedia>> {
  const map = new Map<string, StoredPaperMedia>();
  if (typeof indexedDB === 'undefined') return map;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as StoredPaperMedia[]) ?? [];
        for (const item of items) {
          map.set(item.paperId, item);
        }
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
  return map;
}

export async function deletePaperMedia(paperId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(paperId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

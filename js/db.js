// db.js
// Thin promise-based wrapper around IndexedDB. No external dependencies,
// so the app works offline and needs no build step.

const DB_NAME = 'ironlog';
const DB_VERSION = 1;

const STORES = {
  categories: 'id',
  exercises: 'id',
  entries: 'id',
  settings: 'key',
};

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = req.result;

      if (!db.objectStoreNames.contains('categories')) {
        const store = db.createObjectStore('categories', { keyPath: 'id' });
        store.createIndex('order', 'order');
      }
      if (!db.objectStoreNames.contains('exercises')) {
        const store = db.createObjectStore('exercises', { keyPath: 'id' });
        store.createIndex('categoryId', 'categoryId');
      }
      if (!db.objectStoreNames.contains('entries')) {
        const store = db.createObjectStore('entries', { keyPath: 'id' });
        store.createIndex('date', 'date');
        store.createIndex('categoryId', 'categoryId');
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked — close other tabs running this app.'));
  });

  return dbPromise;
}

function tx(storeName, mode) {
  return openDb().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const db = {
  async getAll(storeName) {
    const store = await tx(storeName, 'readonly');
    return wrap(store.getAll());
  },

  async getAllByIndex(storeName, indexName, value) {
    const store = await tx(storeName, 'readonly');
    return wrap(store.index(indexName).getAll(value));
  },

  async get(storeName, key) {
    const store = await tx(storeName, 'readonly');
    return wrap(store.get(key));
  },

  async put(storeName, value) {
    const store = await tx(storeName, 'readwrite');
    await wrap(store.put(value));
    return value;
  },

  async delete(storeName, key) {
    const store = await tx(storeName, 'readwrite');
    await wrap(store.delete(key));
  },

  async clear(storeName) {
    const store = await tx(storeName, 'readwrite');
    await wrap(store.clear());
  },

  async clearAll() {
    for (const name of Object.keys(STORES)) {
      await this.clear(name);
    }
  },
};

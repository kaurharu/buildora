// Two small tables in the browser's own database (IndexedDB), which can hold photos:
//   copies: the last answer of screens that also open without internet
//   outbox: what is waiting to be sent
// Without IndexedDB (some private windows, tests) they live in memory until the page is closed.
const NAME = 'buildora';
const TABLES = ['copies', 'outbox'];
const memory = Object.fromEntries(TABLES.map((t) => [t, new Map()]));
let opening;

function open() {
  opening ??= new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => TABLES.forEach((t) => request.result.createObjectStore(t, { keyPath: 'id' }));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    return undefined;
  });
  return opening;
}

async function run(table, mode, action, inMemory) {
  const db = await open();
  if (!db) return inMemory(memory[table]);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, mode);
    const request = action(tx.objectStore(table));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error); // for example when the phone is full
  });
}

export const put = (table, row) => run(table, 'readwrite', (s) => s.put(row), (m) => { m.set(row.id, row); });
export const get = (table, id) => run(table, 'readonly', (s) => s.get(id), (m) => m.get(id));
export const all = (table) => run(table, 'readonly', (s) => s.getAll(), (m) => [...m.values()]);
export const remove = (table, id) => run(table, 'readwrite', (s) => s.delete(id), (m) => { m.delete(id); });
export const clear = (table) => run(table, 'readwrite', (s) => s.clear(), (m) => { m.clear(); });

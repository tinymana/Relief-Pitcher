// Careers, records and settings in IndexedDB. Every career write keeps the previous copy as a backup.
const NAME = 'relief', VER = 1; let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> { return (dbp ??= new Promise((ok, no) => { const r = indexedDB.open(NAME, VER); r.onupgradeneeded = () => { for (const s of ['careers', 'kv', 'legacy']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }; r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); }; })); }
function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> { return open().then((db) => new Promise((ok, no) => { const t = db.transaction(store, mode); const q = f(t.objectStore(store)); t.oncomplete = () => ok(q ? q.result : undefined); t.onerror = t.onabort = () => no(t.error); })); }
export const get = <T>(s: string, k: string) => tx<T>(s, 'readonly', (o) => o.get(k) as IDBRequest<T>);
export const put = (s: string, k: string, v: unknown) => tx(s, 'readwrite', (o) => o.put(v, k)); export const del = (s: string, k: string) => tx(s, 'readwrite', (o) => o.delete(k));
export const all = <T>(s: string) => tx<T[]>(s, 'readonly', (o) => o.getAll() as IDBRequest<T[]>);
export interface Slot { v: 1; when: number; label: string; sub: string; state: any }
export async function saveCareer(slot: number, state: any, label: string, sub: string) { const k = 'c' + slot, rec: Slot = { v: 1, when: Date.now(), label, sub, state }; const old = await get<Slot>('careers', k); if (old && old.state?.hero?.name === state.hero.name) await put('careers', k + 'b', old); await put('careers', k, rec); }
const ok = (s: Slot | undefined) => !!(s && s.v === 1 && s.state?.world?.ps?.length && s.state?.hero && Array.isArray(s.state.rng));
export async function loadCareer(slot: number): Promise<Slot | null> { const a = await get<Slot>('careers', 'c' + slot); if (ok(a)) return a!; const b = await get<Slot>('careers', 'c' + slot + 'b'); return ok(b) ? b! : null; }
export async function deleteCareer(slot: number) { await del('careers', 'c' + slot); await del('careers', 'c' + slot + 'b'); }
export async function listCareers(): Promise<(Slot | null)[]> { return Promise.all([0, 1, 2].map((i) => loadCareer(i))); }

// Protect stored bytes. Same-origin script execution still requires separate defenses.
type RecordV1 = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; body: ArrayBuffer; version: string };
// A deletion leaves only a random generation, with no key or diary contents.
type Row = (RecordV1 & { generation?: string }) | { version: string; generation: string };
const store = "diaries";
async function access(scope: string, change?: { expected?: string; next: Row } | { eraseGeneration: string }) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("doodlet-vault", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise<Row | undefined>((resolve, reject) => {
      const tx = db.transaction(store, change ? "readwrite" : "readonly");
      const table = tx.objectStore(store);
      const read = table.get(scope);
      tx.onabort = () => reject(tx.error ?? Error("Diary changed. Reopen the app."));
      tx.oncomplete = () => resolve(read.result);
      read.onsuccess = () => {
        if (!change) return;
        if ("eraseGeneration" in change) {
          // Delete the newest revision, but never a later re-registration.
          if ((read.result?.generation ?? "original") === change.eraseGeneration) {
            const generation = crypto.randomUUID();
            table.put({ generation, version: generation }, scope);
          }
          return;
        }
        if (read.result?.version !== change.expected) return tx.abort();
        table.put(change.next, scope);
      };
    });
  } finally { db.close(); }
}

export async function openVault<T>(scope: string, validate: (data: T) => boolean) {
  const encoder = new TextEncoder();
  const params = { name: "AES-GCM", additionalData: encoder.encode("v1:" + scope) };
  const parse = (raw: string): T => {
    const value = JSON.parse(raw);
    if (!validate(value)) throw Error("Invalid diary");
    return value;
  };
  const decode = async (r: RecordV1) => parse(new TextDecoder().decode(
    await crypto.subtle.decrypt({ ...params, iv: r.iv }, r.key, r.body)
  ));
  const pending = scope + ".cleanup";
  const retry = localStorage.getItem(pending);
  if (retry) {
    await access(scope, { eraseGeneration: retry });
    localStorage.removeItem(scope);
    localStorage.removeItem(pending);
  }
  let record = await access(scope);
  const generation = record?.generation ?? "original";
  let closed = false;
  async function write(value: T) {
    if (closed) throw Error("Diary closed");
    const expected = record?.version;
    const key = (record && "key" in record ? record.key : undefined) ?? await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = await crypto.subtle.encrypt({ ...params, iv }, key, encoder.encode(JSON.stringify(value)));
    const next = { generation, key, iv, body, version: crypto.randomUUID() };
    await access(scope, { expected, next });
    if (closed) throw Error("Diary closed");
    record = next;
  }
  const legacy = localStorage.getItem(scope);
  if (!record && legacy !== null) {
    await write(parse(legacy));
    record = await access(scope);
    if (!record) throw Error("Migration failed");
  }
  const initial = record && "key" in record ? await decode(record) : undefined;
  if (legacy !== null) {
    if (JSON.stringify(initial) !== JSON.stringify(parse(legacy)) || localStorage.getItem(scope) !== legacy)
      throw Error("Conflicting diary copies");
    localStorage.removeItem(scope);
  }
  async function erase() {
    closed = true;
    // Even when localStorage is full, still attempt the IndexedDB deletion.
    try { localStorage.setItem(pending, generation); } catch { /* best effort */ }
    await access(scope, { eraseGeneration: generation });
    record = undefined;
    localStorage.removeItem(scope);
    localStorage.removeItem(pending);
  }
  return { initial, write, erase };
}

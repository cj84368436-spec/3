// Protect stored bytes. Same-origin script execution still requires separate defenses.
type RecordV1 = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; body: ArrayBuffer; version: string };
const store = "diaries";
async function access(scope: string, change?: { expected?: string; next: RecordV1 | null }) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("doodlet-vault", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise<RecordV1 | undefined>((resolve, reject) => {
      const tx = db.transaction(store, change ? "readwrite" : "readonly");
      const table = tx.objectStore(store);
      const read = table.get(scope);
      tx.onabort = () => reject(tx.error ?? Error("Diary changed. Reopen the app."));
      tx.oncomplete = () => resolve(read.result);
      read.onsuccess = () => {
        if (!change) return;
        if (read.result?.version !== change.expected) return tx.abort();
        if (change.next) table.put(change.next, scope);
        else table.delete(scope);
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
  let record = await access(scope);
  async function write(value: T) {
    const expected = record?.version;
    const key = record?.key ?? await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = await crypto.subtle.encrypt({ ...params, iv }, key, encoder.encode(JSON.stringify(value)));
    const next = { key, iv, body, version: crypto.randomUUID() };
    await access(scope, { expected, next });
    record = next;
  }
  const legacy = localStorage.getItem(scope);
  if (!record && legacy !== null) {
    await write(parse(legacy));
    record = await access(scope);
    if (!record) throw Error("Migration failed");
  }
  const initial = record ? await decode(record) : undefined;
  if (legacy !== null) {
    if (JSON.stringify(initial) !== JSON.stringify(parse(legacy)) || localStorage.getItem(scope) !== legacy)
      throw Error("Conflicting diary copies");
    localStorage.removeItem(scope);
  }
  async function erase() {
    await access(scope, { expected: record?.version, next: null });
    record = undefined;
    localStorage.removeItem(scope);
  }
  return { initial, write, erase };
}

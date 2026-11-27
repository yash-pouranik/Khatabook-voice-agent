const databaseName = "pandey-voice-khata";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("pending", { keyPath: "id" });
      request.result.createObjectStore("cache");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function cacheSnapshot(value: unknown) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("cache", "readwrite");
    tx.objectStore("cache").put(value, "shopkeeper");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  database.close();
}

export async function loadSnapshot<T>(): Promise<T | undefined> {
  const database = await openDatabase();
  const value = await new Promise<T | undefined>((resolve, reject) => {
    const request = database.transaction("cache").objectStore("cache").get("shopkeeper");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return value;
}

export async function clearSnapshot() {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("cache", "readwrite");
    tx.objectStore("cache").delete("shopkeeper");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  database.close();
}

export async function queueWrite(value: { id: string }) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("pending", "readwrite");
    tx.objectStore("pending").put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  database.close();
}

export async function pendingWrites<T>(): Promise<T[]> {
  const database = await openDatabase();
  const values = await new Promise<T[]>((resolve, reject) => {
    const request = database.transaction("pending").objectStore("pending").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return values;
}

export async function removePending(id: string) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("pending", "readwrite");
    tx.objectStore("pending").delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  database.close();
}

// Keep a bounded local cache. The URL fragment identifies a particular copy,
// even when two different files have the same name.
// Keep the original database for existing root installations.
const path = new URL(import.meta.env.BASE_URL, location.href).pathname
const database = path === '/' ? 'folio' : 'folio:' + path
const limit = 5
const storeName = 'pdfs'

function transaction(mode, run) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const tx = db.transaction(storeName, mode)
        tx.onabort = () => reject(tx.error)
        const result = run(tx.objectStore(storeName))
        tx.oncomplete = () => resolve(result.result)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export function savePdf(file) {
  const random = crypto.getRandomValues(new Uint32Array(4)).join('-')
  const key = Date.now() + '-' + random
  return transaction('readwrite', store => {
    const saved = store.add(file, key)
    const keys = store.getAllKeys()
    keys.onsuccess = () => {
      for (const old of keys.result.slice(0, -limit)) store.delete(old)
    }
    return saved
  })
}

export function readPdf(key) {
  return transaction('readonly', store => store.get(key))
}

// Preserve the database and URL keys used by earlier root installations.
const path = new URL(import.meta.env.BASE_URL, location.href).pathname
const database = path === '/' ? 'folio' : 'folio:' + path
const limit = 5
let connection

function connect() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 2)
    request.onupgradeneeded = event => {
      const db = request.result
      if (event.oldVersion === 0) db.createObjectStore('pdfs')
      db.createObjectStore('annotations')
      // Version 1 keys start with the time the PDF was opened.
      const recent = db.createObjectStore('recent')
      const keys = request.transaction.objectStore('pdfs').getAllKeys()
      keys.onsuccess = () => recent.put(keys.result.map(key => ({ key })), 'order')
    }
    request.onerror = () => {
      connection = null
      reject(request.error)
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        connection = null
      }
      db.onclose = () => { connection = null }
      resolve(db)
    }
  })
  return connection
}

async function transaction(stores, mode, run) {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    tx.onabort = () => reject(tx.error)
    const result = run(...stores.map(name => tx.objectStore(name)))
    tx.oncomplete = () => resolve(result())
  })
}

function pages(key) {
  return IDBKeyRange.bound([key, 1], [key, Number.MAX_SAFE_INTEGER])
}

// Match manual reopens by name and content. URL restores keep their existing key.
export function savePdf(file, digest, savedKey) {
  return transaction(['pdfs', 'recent', 'annotations'], 'readwrite', (pdfs, recent, ink) => {
    const request = recent.get('order')
    let key, notes
    request.onsuccess = () => {
      const order = request.result
      const previous = order.find(item => savedKey ? item.key === savedKey :
        digest && item.name === file.name && item.digest === digest)
      key = previous?.key ?? savedKey ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
      if (previous) order.splice(order.indexOf(previous), 1)
      else pdfs.put(file, key)
      order.push({ key, name: file.name, digest })
      while (order.length > limit) {
        const old = order.shift()
        pdfs.delete(old.key)
        ink.delete(pages(old.key))
      }
      recent.put(order, 'order')
      notes = ink.getAll(pages(key))
    }
    return () => ({ key, notes: notes.result })
  })
}

export function readPdf(key) {
  return transaction(['pdfs'], 'readonly', pdfs => {
    const request = pdfs.get(key)
    return () => request.result
  })
}

export async function savePage(key, page, strokes) {
  const saved = await transaction(['pdfs', 'annotations'], 'readwrite', (pdfs, ink) => {
    const exists = pdfs.getKey(key)
    if (strokes.length) ink.put({ page, strokes }, [key, page])
    else ink.delete([key, page])
    // Commit before returning to the event loop, even if the user immediately reloads.
    ink.transaction.commit()
    return () => !!exists.result
  })
  // A still-open tab can outlive its PDF's eviction in another tab.
  if (!saved && strokes.length) {
    await transaction(['annotations'], 'readwrite', ink => {
      ink.delete(pages(key))
      return () => {}
    })
  }
  return saved
}

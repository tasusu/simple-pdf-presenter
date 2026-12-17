import { pageLinks } from './pdf-links.js'
import { readPdf, savePage, savePdf } from './pdf-store.js'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createDrauu } from 'drauu'
import { createIcons, FileText, FolderOpen, MonitorDown, Expand, Shrink, ChevronLeft, ChevronRight, ArrowLeft, ArrowRight,
  MousePointer2, PenLine, Highlighter, LayoutGrid, X, Eraser, Undo2, Trash2 } from 'lucide'

const appBase = new URL(import.meta.env.BASE_URL, location.href)
GlobalWorkerOptions.workerSrc = worker
createIcons({ icons: { FileText, FolderOpen, MonitorDown, Expand, Shrink, ChevronLeft, ChevronRight, ArrowLeft, ArrowRight,
  MousePointer2, PenLine, Highlighter, LayoutGrid, X, Eraser, Undo2, Trash2 } })

const $ = selector => document.querySelector(selector)
const stage = $('main')
const sheet = $('#sheet')
const ink = $('#ink')
const links = $('#links')
const pen = createDrauu({ el: ink, brush: { size: 4, mode: 'draw' } })
const modes = document.querySelectorAll('[data-mode]')
const colors = document.querySelectorAll('#colors button')
for (const button of document.querySelectorAll('button'))
  button.setAttribute('aria-label', button.title)

let pdf, renderTask, messageTimer, hideTimer
let current = 0
let target = 1
let renderId = 0
let loadId = 0
let fileKey
let trail = { back: [], forward: [] }
let pendingTrail
let mode = 'draw'
const brushes = {
  draw: { size: 4, color: colors[0] },
  highlight: { size: 32, color: colors[3] },
}
// Keep references to completed strokes so undo also works after switching pages.
const histories = new Map()
function history() {
  if (!histories.has(current)) histories.set(current, [[]])
  return histories.get(current)
}
function updateButtons() {
  for (const direction of ['back', 'forward']) {
    const destination = historyTarget(direction)
    $('#' + direction).disabled = current !== target || !destination
    const action = direction === 'back' ? 'GoBack' : 'GoForward'
    for (const button of links.querySelectorAll('[data-action="' + action + '"]'))
      button.disabled = !destination
  }
  $('#overview').disabled = !pdf
  $('#prev').disabled = !pdf || target <= 1
  $('#next').disabled = !pdf || target >= pdf.numPages
  $('#undo').disabled = history().length <= 1
  $('#clear').disabled = !ink.childElementCount
}
function selectMode(value) {
  if (pen.drawing) return
  mode = value
  applyMode(mode)
}
function applyMode(mode) {
  ink.dataset.mode = mode
  if (mode !== 'cursor' && links.contains(document.activeElement)) document.activeElement.blur()
  links.hidden = mode !== 'cursor'
  pen.mode = mode === 'eraseLine' ? mode : 'draw'
  const brush = brushes[mode]
  if (brush) {
    pen.brush.size = brush.size
    const color = brush.color.style.getPropertyValue('--color')
    pen.brush.color = mode === 'highlight' ? color + '66' : color // 40% opacity
    for (const button of colors) button.setAttribute('aria-pressed', button === brush.color)
  }
  for (const button of modes)
    button.setAttribute('aria-pressed', button.dataset.mode === mode)
}
for (const button of modes) button.onclick = () => selectMode(button.dataset.mode)
for (const button of colors) button.onclick = () => {
  const tool = mode === 'highlight' ? 'highlight' : 'draw'
  brushes[tool].color = button
  selectMode(tool)
}
selectMode('draw')

// Run before Drauu starts the stroke. Keep the selected tool unchanged.
function isEraser(event) {
  return event.pointerType === 'pen' && (event.button === 5 || (event.buttons & 32) !== 0)
}
let eraserContact = null
ink.addEventListener('pointerdown', event => {
  if (pen.drawing || (mode !== 'eraseLine' && !isEraser(event))) return

  if (mode !== 'eraseLine') applyMode('eraseLine')
  // Drauu checks crossings on movement only. Include the initial tap as well.
  const point = new DOMPoint(event.clientX, event.clientY)
    .matrixTransform(ink.getScreenCTM().inverse())
  eraserContact = [...ink.children].filter(path =>
    path.isPointInStroke(point) || (path.getAttribute('stroke-width') === '0' && path.isPointInFill(point))
  )
}, { capture: true })

// Persist only the visible paths, never SVG markup or the undo stack.
function persistInk() {
  if (!fileKey || !current) return
  const key = fileKey
  const strokes = history().at(-1).map(path => ({
    d: path.getAttribute('d'),
    color: path.getAttribute('stroke'),
    width: path.getAttribute('stroke-width'),
  }))
  savePage(key, current, strokes).then(saved => {
    if (!saved && key === fileKey) message('This PDF is no longer saved. Reopen it to save new annotations.')
  }).catch(error => {
    console.warn('Could not save annotations', error)
    if (key === fileKey) message('Could not save annotations. Check your browser storage.')
  })
}

function restoreStroke({ d, color, width }) {
  const path = document.createElementNS(ink.namespaceURI, 'path')
  path.setAttribute('d', d)
  path.setAttribute('stroke', color)
  path.setAttribute('stroke-width', width)
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('fill', width === '0' ? color : 'transparent')
  return path
}

function restore() {
  pen.clear()
  ink.replaceChildren(...history().at(-1))
  selectMode(mode)
  updateButtons()
}
// Drauu emits end on both pointerup and pointercancel for the active pointer.
pen.on('end', () => {
  if (eraserContact) {
    for (const path of eraserContact) path.remove()
  }
  const stack = history()
  if (ink.childElementCount !== stack.at(-1).length) {
    stack.push([...ink.children])
    if (stack.length > 101) stack.shift()
    persistInk()
  }
  if (eraserContact) {
    eraserContact = null
    restore()
  } else {
    updateButtons()
  }
})
$('#undo').onclick = () => {
  if (pen.drawing || history().length < 2) return
  history().pop()
  persistInk()
  restore()
}
$('#clear').onclick = () => {
  if (pen.drawing) return
  history().push([])
  persistInk()
  restore()
}

function message(text) {
  const alert = $('[role=alert]')
  alert.textContent = text
  alert.hidden = false
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => alert.hidden = true, 4000)
}

async function prepareOffline() {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.register(new URL('sw.js', appBase), { scope: appBase.href })
  // register() resolves before the worker finishes caching the PDF.js files.
  const worker = registration.installing
  if (worker && !registration.active) {
    await new Promise((resolve, reject) => {
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') resolve()
        if (worker.state === 'redundant') reject(new Error('Offline cache installation failed'))
      })
    })
    if ($('[role=alert]').hidden) message('Ready for offline use.')
  }
  await navigator.serviceWorker.ready

  if (typeof navigator.install !== 'function' || window.top !== window ||
      matchMedia('(display-mode: standalone)').matches) return
  const install = $('#install')
  install.hidden = false
  install.onclick = async () => {
    install.disabled = true
    try {
      await navigator.install()
      install.hidden = true
    } catch (error) {
      if (error.name !== 'AbortError') message('Installation failed. Check your browser settings and try again.')
    } finally {
      install.disabled = false
    }
  }
  window.addEventListener('appinstalled', () => { install.hidden = true })
}

function inkViewBox(width, height) {
  return '0 0 1600 ' + 1600 * height / width
}

async function render() {
  if (!pdf || !stage.clientHeight) return
  const id = ++renderId
  const number = target
  renderTask?.cancel()
  updateButtons()
  links.inert = true
  ink.style.pointerEvents = 'none'
  try {
    const page = await pdf.getPage(number)
    if (id !== renderId) return
    const { width, height } = page.getViewport({ scale: 1 })
    const fit = Math.min(stage.clientWidth / width, stage.clientHeight / height)
    const scale = Math.min(fit * devicePixelRatio, 6000 / Math.max(width, height))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    renderTask = page.render({ canvas, viewport })
    const annotations = pageLinks(pdf, page, viewport, followLink,
      () => message('Could not find the linked page.')
    ).catch(error => {
      console.warn('Could not load PDF links', error)
      return document.createDocumentFragment()
    })
    const [, layer] = await Promise.all([renderTask.promise, annotations])
    if (id !== renderId) return
    links.replaceChildren(layer)
    $('#sheet canvas').replaceWith(canvas)
    sheet.style.width = width * fit + 'px'
    sheet.style.height = height * fit + 'px'
    ink.setAttribute('viewBox', inkViewBox(width, height))
    if (current !== number) {
      // Only commit a jump once its page has actually replaced the previous one.
      if (pendingTrail) trail = pendingTrail
      pendingTrail = null
      current = number
      if (fileKey) {
        const params = new URLSearchParams({ file: $('#name').textContent, id: fileKey, page: current })
        window.history.replaceState({ fileKey, current, trail }, '', '#' + params)
      }
      restore()
    }
    $('#page').textContent = current
    $('#count').textContent = pdf.numPages
  } catch (error) {
    if (id !== renderId) return
    console.error(error)
    pendingTrail = null
    target = current || 1
    message('Could not display this page.')
  } finally {
    if (id === renderId) {
      links.inert = false
      ink.style.pointerEvents = ''
      updateButtons()
    }
  }
}
new ResizeObserver(render).observe(stage)

async function openPdf(file, savedKey, page = 1) {
  const id = ++loadId
  const base = new URL('pdfjs/', appBase).href
  try {
    // PDF.js transfers the buffer to its worker, so start hashing first.
    const data = await file.arrayBuffer()
    const hash = crypto.subtle?.digest('SHA-256', data).catch(() => null)
    const doc = await getDocument({
      data, cMapUrl: base + 'cmaps/', cMapPacked: true,
      standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/',
      iccUrl: base + 'iccs/', isEvalSupported: false,
    }).promise
    if (id !== loadId) return doc.loadingTask.destroy()
    const bytes = await hash
    if (id !== loadId) return doc.loadingTask.destroy()
    let key, notes = []
    try {
      const digest = bytes && new Uint8Array(bytes).join('-')
      const saved = await savePdf(file, digest, savedKey)
      key = saved.key
      notes = saved.notes
    } catch (error) {
      console.warn('Could not cache PDF', error)
    }
    if (id !== loadId) return doc.loadingTask.destroy()
    $('[role=alert]').hidden = true
    fileKey = key
    if (!key) {
      window.history.replaceState(null, '', location.pathname + location.search)
      message('Could not save this PDF or its annotations locally.')
    }
    slides.close()
    const previous = pdf
    pdf = doc
    current = 0
    target = Number.isInteger(page) && page >= 1 && page <= doc.numPages ? page : 1
    const saved = window.history.state
    trail = savedKey && saved?.fileKey === savedKey && saved.current === target
      ? saved.trail
      : { back: [], forward: [] }
    pendingTrail = null
    histories.clear()
    for (const { page, strokes } of notes) histories.set(page, [strokes.map(restoreStroke)])
    $('#name').textContent = file.name
    document.body.classList.remove('welcome')
    await render()
    previous?.loadingTask.destroy()
  } catch (error) {
    console.error(error)
    if (id === loadId) message(error.name === 'PasswordException'
      ? 'Password-protected PDFs are not supported.' : 'Could not open the PDF.')
  }
}
$('#drop').onclick = $('#open').onclick = () => $('#input').click()
$('#input').onchange = ({ target }) => {
  if (target.files[0]) openPdf(target.files[0])
  target.value = ''
}
const drop = $('#drop')
drop.ondragenter = () => drop.classList.add('dragging')
drop.ondragleave = () => drop.classList.remove('dragging')
window.ondragover = event => event.preventDefault()
window.ondrop = event => {
  drop.classList.remove('dragging')
  event.preventDefault()
  if (event.dataTransfer.files[0]) openPdf(event.dataTransfer.files[0])
}

function followLink(number, action) {
  if (links.hidden || links.inert) return
  if (action === 'GoBack') return followHistory('back')
  if (action === 'GoForward') return followHistory('forward')
  if (number === current) return
  if (action === 'PrevPage' || action === 'NextPage') return move(number - current)
  move(number - current, { back: [...trail.back, current], forward: [] })
}

// Ordinary page turns can land on a history entry. Skip that entry rather
// than making the user press Back or Forward twice.
function historyTarget(direction) {
  return trail[direction].findLast(page => page !== current)
}

function followHistory(direction) {
  if (current !== target || pen.drawing || slides.open) return
  const page = historyTarget(direction)
  if (!page) return
  const opposite = direction === 'back' ? 'forward' : 'back'
  const stack = trail[direction]
  move(page - current, {
    [direction]: stack.slice(0, stack.lastIndexOf(page)),
    [opposite]: [...trail[opposite], current],
  })
}
$('#back').onclick = () => followHistory('back')
$('#forward').onclick = () => followHistory('forward')

function move(delta, nextTrail = null) {
  if (!pdf || pen.drawing || target + delta < 1 || target + delta > pdf.numPages) return
  pendingTrail = nextTrail
  target += delta
  render()
}
$('#prev').onclick = () => move(-1)
$('#next').onclick = () => move(1)

const slides = $('#slides')
const grid = $('#grid')
$('#close').onclick = () => slides.close()
$('#overview').onclick = () => {
  if (pen.drawing || slides.open) return
  const doc = pdf
  const tasks = new Set()
  // Render only visible rows and their neighbors, even for long decks.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      observer.unobserve(entry.target)
      thumbnail(entry.target)
    }
  }, { root: grid, rootMargin: '250px' })

  async function thumbnail(button) {
    try {
      const page = await doc.getPage(Number(button.value))
      if (!button.isConnected || !slides.open) return
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(480 / size.width, 320 / size.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const task = page.render({ canvas, viewport })
      tasks.add(task)
      try {
        await task.promise
        button.prepend(canvas)
        const strokes = histories.get(page.pageNumber)?.at(-1)
        if (strokes?.length) {
          const overlay = document.createElementNS(ink.namespaceURI, 'svg')
          overlay.setAttribute('viewBox', inkViewBox(size.width, size.height))
          overlay.setAttribute('aria-hidden', 'true')
          // Keep the original SVG nodes in the slide and its undo history.
          for (const stroke of strokes) overlay.append(stroke.cloneNode(true))
          canvas.after(overlay)
        }
      } finally {
        tasks.delete(task)
      }
    } catch (error) {
      if (button.isConnected && error.name !== 'RenderingCancelledException')
        button.prepend('Preview unavailable')
    }
  }

  slides.onclose = () => {
    observer.disconnect()
    for (const task of tasks) task.cancel()
    grid.replaceChildren()
    reveal()
  }
  for (let n = 1; n <= doc.numPages; n++) {
    const button = document.createElement('button')
    button.value = n
    button.setAttribute('aria-label', 'Page ' + n)
    if (n === target) button.setAttribute('aria-current', 'page')
    const label = document.createElement('span')
    label.textContent = n
    button.append(label)
    button.onclick = () => {
      slides.close()
      move(n - target)
    }
    grid.append(button)
    observer.observe(button)
  }
  slides.showModal()
  grid.children[target - 1].focus({ preventScroll: true })
  grid.children[target - 1].scrollIntoView({ block: 'center' })
}

async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    message('Full screen is unavailable in this browser.')
  }
}
$('#full').onclick = $('#exit').onclick = fullscreen
function reveal() {
  clearTimeout(hideTimer)
  document.body.classList.remove('idle')
  if (document.fullscreenElement) hideTimer = setTimeout(() => {
    if (!$('nav:hover, #exit:hover')) document.body.classList.add('idle')
  }, 1800)
}
document.onfullscreenchange = reveal
document.onpointermove = document.onpointerdown = reveal
document.onkeydown = event => {
  if (!pdf) return
  const key = event.key.toLowerCase()
  if (event.altKey) {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey &&
        (key === 'arrowleft' || key === 'arrowright')) {
      event.preventDefault()
      followHistory(key === 'arrowleft' ? 'back' : 'forward')
    }
    return
  }
  if (pen.drawing) return
  if (slides.open) {
    if (key === 'g' && !event.repeat) slides.close()
    return
  }
  if (event.ctrlKey || event.metaKey) {
    if (key !== 'z' || event.shiftKey) return
    event.preventDefault()
    $('#undo').click()
    return
  }
  if (key === 'arrowright') move(1)
  else if (key === 'arrowleft') move(-1)
  else if (key === 'f' && !event.repeat) fullscreen()
  else if (key === 'g' && !event.repeat) $('#overview').click()
  else if (key === 'h') selectMode('highlight')
  else if (key === 'p') selectMode('draw')
  else if (key === 'e') selectMode('eraseLine')
  else if (key === 'v') selectMode('cursor')
  else return
  event.preventDefault()
}
async function start() {
  const params = new URLSearchParams(location.hash.slice(1))
  const name = params.get('file')
  if (!name) return

  const key = params.get('id')
  let file
  try {
    if (key) file = await readPdf(key)
  } catch (error) {
    console.warn('Could not restore PDF', error)
  }
  if (loadId) return // A file was opened while waiting for IndexedDB.
  if (file?.name === name) return openPdf(file, key, Number(params.get('page')))

  const alert = $('[role=alert]')
  alert.textContent = 'This PDF is unavailable in this browser. Select the file again.'
  alert.hidden = false
}

updateButtons()
start().then(prepareOffline).catch(error => {
  console.warn('Offline support unavailable', error)
  message('Could not save the app for offline use. Check your connection and reload.')
})

import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createDrauu } from 'drauu'
import { createIcons, FileText, FolderOpen, Expand, Shrink, ChevronLeft, ChevronRight,
  MousePointer2, PenLine, Eraser, Undo2, Trash2 } from 'lucide'

GlobalWorkerOptions.workerSrc = worker
createIcons({ icons: { FileText, FolderOpen, Expand, Shrink, ChevronLeft, ChevronRight,
  MousePointer2, PenLine, Eraser, Undo2, Trash2 } })

const $ = selector => document.querySelector(selector)
const stage = $('main')
const sheet = $('#sheet')
const ink = $('#ink')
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
let mode = 'draw'
// Keep references to completed strokes so undo also works after switching pages.
const histories = new Map()
function history() {
  if (!histories.has(current)) histories.set(current, [[]])
  return histories.get(current)
}
function updateButtons() {
  $('#prev').disabled = !pdf || target <= 1
  $('#next').disabled = !pdf || target >= pdf.numPages
  $('#undo').disabled = history().length <= 1
  $('#clear').disabled = !ink.childElementCount
}
function selectMode(value) {
  mode = value
  ink.dataset.mode = mode
  pen.mode = mode === 'eraseLine' ? mode : 'draw'
  for (const button of modes)
    button.setAttribute('aria-pressed', button.dataset.mode === mode)
}
for (const button of modes) button.onclick = () => selectMode(button.dataset.mode)
for (const button of colors) button.onclick = () => {
  pen.brush.color = button.style.getPropertyValue('--color')
  for (const other of colors) other.setAttribute('aria-pressed', other === button)
  selectMode('draw')
}
colors[0].click()
function restore() {
  pen.clear()
  ink.replaceChildren(...history().at(-1))
  selectMode(mode)
  updateButtons()
}
pen.on('end', () => {
  const stack = history()
  if (ink.childElementCount !== stack.at(-1).length) {
    stack.push([...ink.children])
    if (stack.length > 101) stack.shift()
  }
  updateButtons()
})
$('#undo').onclick = () => {
  if (pen.drawing || history().length < 2) return
  history().pop()
  restore()
}
$('#clear').onclick = () => {
  if (pen.drawing) return
  history().push([])
  restore()
}

function message(text) {
  const alert = $('[role=alert]')
  alert.textContent = text
  alert.hidden = false
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => alert.hidden = true, 4000)
}

async function render() {
  if (!pdf || !stage.clientHeight) return
  const id = ++renderId
  const number = target
  renderTask?.cancel()
  updateButtons()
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
    await renderTask.promise
    if (id !== renderId) return
    $('canvas').replaceWith(canvas)
    sheet.style.width = width * fit + 'px'
    sheet.style.height = height * fit + 'px'
    ink.setAttribute('viewBox', '0 0 1600 ' + 1600 * height / width)
    if (current !== number) {
      current = number
      restore()
    }
    $('#page').textContent = current
    $('#count').textContent = pdf.numPages
  } catch (error) {
    if (id !== renderId) return
    console.error(error)
    target = current || 1
    message('ページを描画できませんでした')
  } finally {
    if (id === renderId) {
      ink.style.pointerEvents = ''
      updateButtons()
    }
  }
}
new ResizeObserver(render).observe(stage)

async function openPdf(file) {
  const id = ++loadId
  const base = new URL('/pdfjs/', location.href).href
  try {
    const source = file ? { data: await file.arrayBuffer() } : { url: '/Fourier-Series.pdf' }
    const doc = await getDocument({
      ...source, cMapUrl: base + 'cmaps/', cMapPacked: true,
      standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/',
      iccUrl: base + 'iccs/', isEvalSupported: false,
    }).promise
    if (id !== loadId) return doc.loadingTask.destroy()
    $('[role=alert]').hidden = true
    const previous = pdf
    pdf = doc
    current = 0
    target = 1
    histories.clear()
    $('#name').textContent = file?.name ?? 'Fourier-Series.pdf'
    await render()
    previous?.loadingTask.destroy()
  } catch (error) {
    console.error(error)
    if (id === loadId) message(error.name === 'PasswordException'
      ? 'パスワード付き PDF には対応していません' : 'PDFを開けませんでした')
  }
}
$('#open').onclick = () => $('#input').click()
$('#input').onchange = ({ target }) => {
  if (target.files[0]) openPdf(target.files[0])
  target.value = ''
}
window.ondragover = event => event.preventDefault()
window.ondrop = event => {
  event.preventDefault()
  if (event.dataTransfer.files[0]) openPdf(event.dataTransfer.files[0])
}
function move(delta) {
  if (!pdf || pen.drawing || target + delta < 1 || target + delta > pdf.numPages) return
  target += delta
  render()
}
$('#prev').onclick = () => move(-1)
$('#next').onclick = () => move(1)

async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    message('このブラウザでは全画面表示を利用できません')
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
  if (event.altKey || pen.drawing) return
  const key = event.key.toLowerCase()
  if (event.ctrlKey || event.metaKey) {
    if (key !== 'z' || event.shiftKey) return
    event.preventDefault()
    $('#undo').click()
    return
  }
  if (key === 'arrowright') move(1)
  else if (key === 'arrowleft') move(-1)
  else if (key === 'f' && !event.repeat) fullscreen()
  else if (key === 'p') selectMode('draw')
  else if (key === 'e') selectMode('eraseLine')
  else if (key === 'v') selectMode('cursor')
  else return
  event.preventDefault()
}
updateButtons()
openPdf()

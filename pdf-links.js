import { AnnotationType } from 'pdfjs-dist'

async function destinationPage(doc, page, { dest, action }) {
  switch (action) {
    case 'FirstPage': return 1
    case 'LastPage': return doc.numPages
    case 'NextPage': return Math.min(page + 1, doc.numPages)
    case 'PrevPage': return Math.max(page - 1, 1)
  }
  const destination = typeof dest === 'string' ? await doc.getDestination(dest) : dest
  const ref = destination?.[0]
  if (ref == null) return null
  const index = Number.isInteger(ref) ? ref : await doc.getPageIndex(ref)
  return index + 1
}

export async function pageLinks(doc, page, viewport, navigate, onError) {
  const links = document.createDocumentFragment()
  const annotations = await page.getAnnotations({ intent: 'display' })
  for (const item of annotations) {
    if (item.annotationType !== AnnotationType.LINK || !item.rect || item.noHTML) continue
    let link
    if (item.url && /^https?:\/\//i.test(item.url)) {
      link = document.createElement('a')
      link.href = item.url
      link.title = item.url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.draggable = false
    } else if (item.action === 'GoBack' || item.action === 'GoForward') {
      link = document.createElement('button')
      link.dataset.action = item.action
      link.title = item.action === 'GoBack' ? 'Back in link history' : 'Forward in link history'
      link.onclick = () => navigate(null, item.action)
    } else if (item.dest || ['FirstPage', 'LastPage', 'NextPage', 'PrevPage'].includes(item.action)) {
      link = document.createElement('button')
      link.title = 'Go to linked slide'
      link.onclick = async () => {
        try {
          const number = await destinationPage(doc, page.pageNumber, item)
          if (!link.isConnected) return
          if (Number.isInteger(number) && number >= 1 && number <= doc.numPages) navigate(number, item.action)
          else onError()
        } catch {
          if (link.isConnected) onError()
        }
      }
    } else continue

    const [x1, y1] = viewport.convertToViewportPoint(item.rect[0], item.rect[1])
    const [x2, y2] = viewport.convertToViewportPoint(item.rect[2], item.rect[3])
    Object.assign(link.style, {
      left: Math.min(x1, x2) / viewport.width * 100 + '%',
      top: Math.min(y1, y2) / viewport.height * 100 + '%',
      width: Math.abs(x2 - x1) / viewport.width * 100 + '%',
      height: Math.abs(y2 - y1) / viewport.height * 100 + '%',
    })
    link.setAttribute('aria-label', link.title)
    links.append(link)
  }
  return links
}

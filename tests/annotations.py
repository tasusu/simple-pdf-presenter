"""Run with python -B tests/annotations.py after npm run build."""
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

from link_history import ROOT, StaticFiles


def exercise(browser, url):
    source = browser.new_page()
    source.set_content('<p style="break-after:page">First</p><p>Second</p>')
    data = source.pdf()
    source.set_content('<p>Different document</p>')
    other = source.pdf()
    source.close()

    tab = browser.new_page()
    # Simulate a URL and file saved before annotations were introduced.
    tab.goto(url + 'app.svg')
    tab.evaluate("""bytes => new Promise((resolve, reject) => {
        const request = indexedDB.open('folio', 1)
        request.onupgradeneeded = () => {
            const file = new File([new Uint8Array(bytes)], 'talk.pdf', {type:'application/pdf'})
            request.result.createObjectStore('pdfs').put(file, 'legacy')
        }
        request.onerror = () => reject(request.error)
        request.onsuccess = () => { request.result.close(); resolve() }
    })""", list(data))
    tab.goto(url + '#file=talk.pdf&id=legacy&page=1')
    ink = tab.locator('#ink path')
    key = tab.keyboard.press

    def open_file(name, content=data):
        old = tab.url
        tab.set_input_files('#input', dict(name=name, mimeType='application/pdf', buffer=content))
        tab.wait_for_function('old => location.href !== old', arg=old, timeout=5000)
        expect(tab.locator('#page')).to_have_text('1')
        return parse_qs(urlsplit(tab.url).fragment)['id'][0]

    def reload_at(page):
        tab.reload()
        expect(tab.locator('#page')).to_have_text(str(page))

    expect(tab.locator('#count')).to_have_text('2')
    first = 'legacy'
    tab.mouse.move(560, 250)
    tab.mouse.down()
    tab.mouse.move(680, 250, steps=10)
    tab.mouse.up()
    stroke = ink.get_attribute('d')
    key('ArrowRight')
    expect(tab.locator('#page')).to_have_text('2')
    key('h')
    tab.mouse.click(600, 300)
    reload_at(2)
    expect(ink).to_have_attribute('fill', '#ffbd3866')
    key('g')
    expect(tab.locator('#grid [value="1"] svg path')).to_have_attribute('d', stroke)
    key('Escape')
    tab.locator('#clear').click()
    reload_at(2)
    expect(ink).to_have_count(0)
    key('ArrowLeft')
    expect(ink).to_have_attribute('d', stroke)
    key('e')
    tab.mouse.click(610, 250)
    reload_at(1)
    expect(ink).to_have_count(0)
    tab.mouse.click(600, 300)
    tab.mouse.click(630, 300)
    key('Control+z')
    reload_at(1)
    expect(ink).to_have_count(1)

    # Same filename with different bytes must not inherit the original ink.
    second = open_file('talk.pdf', other)
    assert first != second
    expect(ink).to_have_count(0)
    tab.mouse.click(600, 300)
    for n in range(3):
        open_file(f'{n}.pdf')
        expect(ink).to_have_count(0)
    assert open_file('talk.pdf') == first
    expect(ink).to_have_count(1)
    open_file('sixth.pdf')
    # Reopening the first PDF made the second one the least recently used.
    files, pages = tab.evaluate("""async () => {
        const db = await new Promise(resolve => {
            indexedDB.open('folio').onsuccess = e => resolve(e.target.result)
        })
        const names = ['pdfs', 'annotations']
        const tx = db.transaction(names)
        return Promise.all(names.map(name => new Promise(resolve => {
            tx.objectStore(name).getAllKeys().onsuccess = e => resolve(e.target.result)
        })))
    }""")
    assert len(files) == 5 and first in files and second not in files
    assert pages == [[first, 1]], pages
    assert open_file('talk.pdf') == first
    expect(ink).to_have_count(1)
    assert open_file('talk.pdf', other) != second
    expect(ink).to_have_count(0)


if __name__ == '__main__':
    handler = partial(StaticFiles, directory=str(ROOT / 'docs'))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with pw.chromium.launch(executable_path=shutil.which('chromium')) as browser:
                exercise(browser, f'http://127.0.0.1:{server.server_port}/')
        finally:
            server.shutdown()
    print('Annotation persistence and eviction passed')

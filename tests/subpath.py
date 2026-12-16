"""Exercise independent builds on one static origin, then restart without the server."""
import io
import json
import shutil
import subprocess
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urljoin

from playwright.sync_api import expect, sync_playwright
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen.canvas import Canvas

from link_history import ROOT, StaticFiles

PATHS = ['/simple-pdf-presenter/', '/talks/demo/', '/']


def fixture():
    data = io.BytesIO()
    pdf = Canvas(data)
    pdfmetrics.registerFont(UnicodeCIDFont('HeiseiMin-W3'))
    pdf.setFont('HeiseiMin-W3', 32)
    pdf.drawString(50, 600, '\u65e5\u672c\u8a9e')
    pdf.showPage()
    pdf.drawString(50, 600, 'Second page')
    pdf.save()
    return dict(name='slides.pdf', mimeType='application/pdf', buffer=data.getvalue())


def check_install(browser, base, path):
    tab = browser.new_page()
    tab.goto(base)
    tab.wait_for_function('scope => navigator.serviceWorker.controller?.scriptURL === scope + "sw.js"', arg=base)
    assert tab.evaluate('navigator.serviceWorker.ready.then(r => r.scope)') == base
    cdp = browser.new_cdp_session(tab)
    result = cdp.send('Page.getAppManifest')
    assert result['url'] == base + 'manifest.webmanifest' and not result['errors'], result
    manifest = json.loads(result['data'])
    assert manifest['id'] == path
    for field in ['start_url', 'scope']:
        assert urljoin(result['url'], manifest[field]) == base
    for icon in manifest['icons']:
        assert urljoin(result['url'], icon['src']).startswith(base)
    assert not cdp.send('Page.getInstallabilityErrors')['installabilityErrors']
    # Each worker's cache must contain only files under its deployment path.
    entries = tab.evaluate('''async prefix => {
        const names = (await caches.keys()).filter(name => name.startsWith(prefix))
        if (names.length !== 1) throw Error('Unexpected caches: ' + names)
        return (await (await caches.open(names[0])).keys()).map(req => req.url)
    }''', cache_prefix(path))
    assert base + 'index.html' in entries and all(url.startswith(base) for url in entries)
    tab.close()


def cache_prefix(path):
    return 'spp-static:' + quote(path, safe='') + ':'


def check_offline(browser, base, pdf):
    tab = browser.new_page()
    assert tab.goto(base + '?offline=1').from_service_worker
    expect(tab.locator('#welcome')).to_be_visible()
    assert tab.evaluate('navigator.serviceWorker.controller.scriptURL') == base + 'sw.js'
    with tab.expect_response(lambda res: res.url.endswith('/UniJIS-UCS2-H.bcmap')) as cmap:
        tab.set_input_files('#input', pdf)
        expect(tab.locator('#count')).to_have_text('2')
    assert cmap.value.from_service_worker and cmap.value.ok
    assert cmap.value.url.startswith(base + 'pdfjs/cmaps/')
    tab.keyboard.press('ArrowRight')
    expect(tab.locator('#page')).to_have_text('2')
    assert tab.reload().from_service_worker
    expect(tab.locator('#page')).to_have_text('2')
    assert tab.goto(base + 'index.html').from_service_worker
    expect(tab.locator('#welcome')).to_be_visible()
    tab.close()


def run(chromium, tmp):
    site = tmp / 'site'
    for path in reversed(PATHS):
        subprocess.run(['node', 'node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error',
                        '--base', path, '--outDir', site / path.strip('/')], cwd=ROOT, check=True)

    def launch():
        return chromium.launch_persistent_context(tmp / 'profile', executable_path=shutil.which('chromium'))

    handler = partial(StaticFiles, directory=str(site))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        with launch() as browser:
            probe = browser.pages[0]
            probe.goto(origin + '/app.svg')
            # Simulate stale versions alongside an unrelated application.
            stale = {path: cache_prefix(path) + 'old' for path in PATHS}
            for name in [*stale.values(), 'unrelated']:
                probe.evaluate('name => caches.open(name).then(() => true)', name)
            for path in PATHS:
                check_install(browser, origin + path, path)
                keys = probe.evaluate('caches.keys()')
                assert stale.pop(path) not in keys and 'unrelated' in keys
                assert set(stale.values()).issubset(keys)
                print('Manifest and worker passed', path)
        server.shutdown()

    with launch() as browser:
        pdf = fixture()
        for path in PATHS:
            check_offline(browser, origin + path, pdf)
            print('Offline PDF and reload passed', path)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        run(pw.chromium, Path(tmp))

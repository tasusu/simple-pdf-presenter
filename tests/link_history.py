"""Browser regression test. Run with python tests/link_history.py after npm run build."""
import shutil
import subprocess
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def exercise(tab, url, fixture):
    tab.goto(url)
    expect(tab.locator('#welcome')).to_be_visible()
    expect(tab.locator('footer')).to_be_hidden()
    with tab.expect_file_chooser() as chooser:
        tab.locator('#drop').click()
    chooser.value.set_files(fixture)
    expect(tab.locator('#welcome')).to_be_hidden()
    expect(tab.locator('footer')).to_be_visible()
    expect(tab.locator('#count')).to_have_text('20')
    back, forward = tab.locator('#back'), tab.locator('#forward')
    jump = tab.locator('#links button:not([data-action])')
    ink = tab.locator('#ink path')
    key = tab.keyboard.press

    def at(number):
        expect(tab.locator('#page')).to_have_text(str(number))
        assert parse_qs(urlsplit(tab.url).fragment)['page'] == [str(number)]

    key('ArrowRight')
    at(2)
    expect(back).to_be_disabled()
    expect(jump.first).to_be_hidden()
    tab.mouse.move(280, 250)
    tab.mouse.down()
    tab.mouse.move(400, 250, steps=8)
    tab.mouse.up()
    expect(ink).to_have_count(1)
    stroke = ink.get_attribute('d')
    key('v')
    jump.nth(2).click()  # self link
    expect(back).to_be_disabled()
    expect(tab.locator('[data-action=GoForward]')).to_be_disabled()
    jump.first.click()
    at(20)
    expect(ink).to_have_count(0)
    tab.locator('[data-action=GoBack]').click()
    at(2)
    expect(ink).to_have_attribute('d', stroke)
    tab.locator('[data-action=GoForward]').click()
    at(20)
    key('ArrowLeft')
    at(19)
    key('Alt+ArrowLeft')
    at(2)
    expect(ink).to_have_attribute('d', stroke)
    key('Alt+ArrowRight')
    at(19)
    key('ArrowRight')
    at(20)

    # Nested jump, back twice, forward once, and reload the current entry.
    jump.first.click()
    at(3)
    back.click()
    at(20)
    back.click()
    at(2)
    forward.click()
    at(20)
    tab.reload()
    at(20)
    expect(forward).to_be_enabled()
    back.click()
    at(2)
    expect(ink).to_have_attribute('d', stroke)
    key('v')
    jump.nth(1).click()
    at(3)
    expect(forward).to_be_disabled()
    back.click()
    at(2)
    expect(back).to_be_disabled()

    # Overview and consecutive turns leave the link history untouched.
    key('g')
    tab.locator('#grid button[value="4"]').click()
    at(4)
    expect(back).to_be_disabled()
    forward.click()
    at(3)
    tab.set_viewport_size({'width': 375, 'height': 740})
    expect(back).to_be_in_viewport()
    expect(forward).to_be_in_viewport()
    back.click()
    at(4)
    tab.set_input_files('#input', {'name': 'second.pdf', 'mimeType': 'application/pdf',
                                   'buffer': fixture.read_bytes()})
    expect(tab.locator('#name')).to_have_text('second.pdf')
    at(1)
    expect(back).to_be_disabled()
    expect(forward).to_be_disabled()
    key('Alt+ArrowLeft')
    at(1)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        subprocess.run(['pdflatex', '-no-shell-escape', '-halt-on-error',
                        '-interaction=batchmode', ROOT / 'tests/appendix.tex'],
                       cwd=tmp, check=True)
        handler = partial(StaticFiles, directory=str(ROOT / 'docs'))
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
                exercise(browser.new_page(), f'http://127.0.0.1:{server.server_port}/',
                         Path(tmp) / 'appendix.pdf')
                browser.close()
            finally:
                server.shutdown()
    print('Beamer link history passed')

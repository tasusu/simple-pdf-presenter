"""Check a cold start after actually shutting down the local Vite server."""
import shutil
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def exercise(chromium, mode, profile, base):
    def launch(supported=True):
        directory = Path(profile) / ('supported' if supported else 'unsupported')
        return chromium.launch_persistent_context(directory, executable_path=shutil.which('chromium'))

    # Use Vite's server API so closing stdin shuts down the server on all platforms.
    factory = 'createServer' if mode == 'dev' else 'preview'
    script = f"""
        import {{ {factory} }} from 'vite'
        const server = await {factory}({{ logLevel: 'error', base: '{base}' }})
        {'await server.listen()' if mode == 'dev' else ''}
        console.log(server.resolvedUrls.local[0])
        process.stdin.on('end', async () => {{ await server.close(); process.exit() }}).resume()
    """
    with subprocess.Popen(['node', '--input-type=module', '-e', script], cwd=ROOT,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as server:
        url = server.stdout.readline().strip()
        assert url.startswith('http://localhost:') and url.endswith(base), url
        for supported in (False, True):
            # Use separate profiles so each case exercises the first download.
            with launch(supported) as browser:
                tab = browser.pages[0]
                api = 'async () => {}' if supported else 'undefined'
                tab.add_init_script(f"Object.defineProperty(navigator, 'install', {{value: {api}}})")
                tab.goto(url)
                if supported:
                    expect(tab.locator('#install')).to_be_visible(timeout=15000)
                else:
                    tab.wait_for_function('navigator.serviceWorker.controller !== null', timeout=15000)
                    expect(tab.locator('#install')).to_be_hidden()
                assert tab.evaluate('!!navigator.serviceWorker.controller')
                expect(tab.locator('[role=alert]')).to_be_hidden()
                expect(tab.locator('[role=alert]')).to_have_text('')
                expect(tab.locator('#welcome')).to_be_visible()
                if mode == 'dev':
                    expect(tab.locator('script[src$="/@vite/client"]')).to_have_count(1)
        server.stdin.close()
        assert server.wait(timeout=10) == 0

    with launch() as browser:
        tab = browser.pages[0]
        assert tab.goto(url).from_service_worker
        expect(tab.locator('script[src$="/@vite/client"]')).to_have_count(0)
        expect(tab.locator('#welcome')).to_be_visible()
        # Generate a local two-page PDF without shipping a demo with the app.
        source = browser.new_page()
        source.set_content('<p style="break-after:page">One</p><p>Two</p>')
        data = source.pdf()
        source.close()
        tab.locator('#drop').evaluate('''(el, bytes) => {
            const dataTransfer = new DataTransfer()
            dataTransfer.items.add(new File([new Uint8Array(bytes)], 'slides.pdf', {type:'application/pdf'}))
            el.dispatchEvent(new DragEvent('drop', {dataTransfer, bubbles:true, cancelable:true}))
        }''', list(data))
        expect(tab.locator('#count')).to_have_text('2')
        expect(tab.locator('#welcome')).to_be_hidden()
        tab.wait_for_function("location.hash.includes('file=')")
        tab.keyboard.press('ArrowRight')
        tab.wait_for_function("location.hash.endsWith('page=2')")
        tab.reload()
        expect(tab.locator('#welcome')).to_be_hidden()
        expect(tab.locator('#page')).to_have_text('2')
    print(mode, base, 'offline restart passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for base in ('/simple-pdf-presenter/', '/'):
            for mode in ('dev', 'preview'):
                if mode == 'preview':
                    args = [] if base == '/' else ['--', '--base', base]
                    subprocess.run(['npm', 'run', 'build', *args], cwd=ROOT, check=True)
                with tempfile.TemporaryDirectory() as profile:
                    exercise(pw.chromium, mode, profile, base)

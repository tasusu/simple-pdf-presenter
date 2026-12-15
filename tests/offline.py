"""Check a cold start after actually shutting down the local Vite server."""
import shutil
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def exercise(chromium, mode, profile):
    def launch():
        return chromium.launch_persistent_context(profile, executable_path=shutil.which('chromium'))

    # Use Vite's server API so closing stdin shuts down the server on all platforms.
    factory = 'createServer' if mode == 'dev' else 'preview'
    script = f"""
        import {{ {factory} }} from 'vite'
        const server = await {factory}({{ logLevel: 'error' }})
        {'await server.listen()' if mode == 'dev' else ''}
        console.log(server.resolvedUrls.local[0])
        process.stdin.on('end', async () => {{ await server.close(); process.exit() }}).resume()
    """
    with subprocess.Popen(['node', '--input-type=module', '-e', script], cwd=ROOT,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as server:
        url = server.stdout.readline().strip()
        assert url.startswith('http://localhost:'), url
        with launch() as browser:
            tab = browser.pages[0]
            tab.add_init_script("Object.defineProperty(navigator, 'install', {value: async () => {}})")
            tab.goto(url)
            expect(tab.locator('#install')).to_be_visible(timeout=15000)
            expect(tab.locator('[role=alert]')).to_have_text('オフラインで起動できるようになりました。')
            assert tab.evaluate('!!navigator.serviceWorker.controller')
            expect(tab.locator('#count')).to_have_text('6')
            if mode == 'dev':
                expect(tab.locator('script[src="/@vite/client"]')).to_have_count(1)
        server.stdin.close()
        assert server.wait(timeout=10) == 0

    with launch() as browser:
        tab = browser.pages[0]
        assert tab.goto(url).from_service_worker
        expect(tab.locator('script[src="/@vite/client"]')).to_have_count(0)
        expect(tab.locator('#count')).to_have_text('6')
        tab.set_input_files('#input', ROOT / 'public/Fourier-Series.pdf')
        tab.wait_for_function("location.hash.includes('file=')")
        tab.keyboard.press('ArrowRight')
        tab.wait_for_function("location.hash.endsWith('page=2')")
        tab.reload()
        expect(tab.locator('#page')).to_have_text('2')
    print(mode, 'offline restart passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for mode, build in [('dev', 'predev'), ('preview', 'build')]:
            subprocess.run(['npm', 'run', build], cwd=ROOT, check=True)
            with tempfile.TemporaryDirectory() as profile:
                exercise(pw.chromium, mode, profile)

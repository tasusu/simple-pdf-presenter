import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { build, defineConfig } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig(({ command, isPreview }) => ({
  base: '/',
  build: { outDir: 'docs' },
  // Serve a bundled fallback alongside Vite's live modules at the same origin.
  publicDir: command === 'serve' && !isPreview ? '.folio-offline' : 'public',
  plugins: [
    {
      name: 'build-offline-fallback',
      apply: (_, env) => env.command === 'serve' && !env.isPreview,
      async config(config) {
        // Include CLI --base overrides in the offline copy before Vite indexes publicDir.
        await build({ base: config.base, build: { outDir: '.folio-offline' }, logLevel: 'error' })
      },
    },
    viteStaticCopy({
      targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(dir => ({
        src: 'node_modules/pdfjs-dist/' + dir,
        dest: 'pdfjs',
        // Keep the resource directory, e.g. pdfjs/cmaps/UniJIS-UCS2-H.bcmap.
        rename: { stripBase: 2 },
      })),
    }),
    {
      name: 'folio-offline',
      apply: 'build',
      // Run after PDF.js resources and hashed bundles have been written.
      closeBundle() {
        const dir = this.environment.config.build.outDir
        // Unlike start_url and scope, a manifest ID resolves against the origin.
        const manifestPath = join(dir, 'manifest.webmanifest')
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        manifest.id = this.environment.config.base
        writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
        const files = readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter(entry => entry.isFile() && entry.name !== 'sw.js' && entry.name !== '.nojekyll')
          .map(entry => join(entry.parentPath, entry.name))
          .sort()
        const assets = files.map(file => relative(dir, file).replaceAll('\\', '/'))
        const hash = createHash('sha256').update(JSON.stringify(assets))
        for (const file of files) hash.update(readFileSync(file))
        writeFileSync(join(dir, 'sw.js'), [
          'const LIVE_DEV = ' + (dir === '.folio-offline'),
          'const VERSION = ' + JSON.stringify(hash.digest('hex')),
          'const ASSETS = ' + JSON.stringify(assets),
          readFileSync('sw.js', 'utf8'),
        ].join('\n'))
        // GitHub Pages should serve the built files directly.
        if (dir === 'docs') writeFileSync(join(dir, '.nojekyll'), '')
      },
    },
  ],
}))

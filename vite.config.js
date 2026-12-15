import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig(({ command, isPreview }) => ({
  // Serve a bundled fallback alongside Vite's live modules at the same origin.
  publicDir: command === 'serve' && !isPreview ? '.folio-offline' : 'public',
  plugins: [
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
        const files = readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter(entry => entry.isFile() && entry.name !== 'sw.js')
          .map(entry => join(entry.parentPath, entry.name))
          .sort()
        const assets = files.map(file => '/' + relative(dir, file).replaceAll('\\', '/'))
        const hash = createHash('sha256').update(JSON.stringify(assets))
        for (const file of files) hash.update(readFileSync(file))
        const cache = 'folio-static-' + hash.digest('hex')
        writeFileSync(join(dir, 'sw.js'), [
          'const LIVE_DEV = ' + (dir === '.folio-offline'),
          'const CACHE = ' + JSON.stringify(cache),
          'const ASSETS = ' + JSON.stringify(assets),
          readFileSync('sw.js', 'utf8'),
        ].join('\n'))
      },
    },
  ],
}))

import { defineConfig } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig({
  plugins: [viteStaticCopy({
    targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(dir => ({
      src: 'node_modules/pdfjs-dist/' + dir,
      dest: 'pdfjs',
      // Keep the resource directory, e.g. pdfjs/cmaps/UniJIS-UCS2-H.bcmap.
      rename: { stripBase: 2 },
    })),
  })],
})

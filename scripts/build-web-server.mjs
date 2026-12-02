import { build } from 'esbuild'
import { resolve } from 'node:path'

await build({
  entryPoints: [resolve('src/web/server.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: resolve('dist-web/server.mjs'),
  alias: {
    electron: resolve('src/web/electron-shim.ts')
  },
  banner: {
    js: '// Built self-hosted Web server bundle for midea-cloud-control (Node 22+)'
  }
})
console.log('Built dist-web/server.mjs')

// Teste do leitura de rede (readonly) em páginas-fixture, dentro do Electron real. Uso: node scripts/fill-test.mjs
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import electron from 'electron'

await build({ entryPoints: ['test/e2e/tapMain.ts'], outfile: 'dist-test/tapMain.js', bundle: true, platform: 'node', format: 'cjs', external: ['electron'], logLevel: 'error' })
const r = spawnSync(electron, ['dist-test/tapMain.js'], { stdio: 'inherit' })
process.exit(r.status ?? 1)

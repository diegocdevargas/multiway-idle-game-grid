// Teste do preenchimento de login em páginas-fixture, dentro do Electron real. Uso: node scripts/fill-test.mjs
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import electron from 'electron'

await build({ entryPoints: ['test/e2e/fillMain.ts'], outfile: 'dist-test/fillMain.js', bundle: true, platform: 'node', format: 'cjs', external: ['electron'], logLevel: 'error' })
const r = spawnSync(electron, ['dist-test/fillMain.js'], { stdio: 'inherit' })
process.exit(r.status ?? 1)

import { build } from 'esbuild'
import { cpSync, mkdirSync, rmSync } from 'node:fs'

rmSync('dist', { recursive: true, force: true })
const common = { bundle: true, sourcemap: true, logLevel: 'info' }

// main e preload: CJS autocontido (o preload com sandbox:true não consegue require de arquivos locais)
await build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main/main.js', platform: 'node', format: 'cjs', external: ['electron'], target: 'node24' })
await build({ ...common, entryPoints: ['src/preload/ui.ts'], outfile: 'dist/preload/ui.js', platform: 'node', format: 'cjs', external: ['electron'], target: 'node24' })
await build({ ...common, entryPoints: ['src/renderer/renderer.ts'], outfile: 'dist/renderer/renderer.js', platform: 'browser', format: 'iife', target: 'chrome140' })

mkdirSync('dist/renderer', { recursive: true })
cpSync('assets', 'dist/assets', { recursive: true })
cpSync('src/renderer/index.html', 'dist/renderer/index.html')
cpSync('src/renderer/style.css', 'dist/renderer/style.css')

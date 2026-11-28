// Roda dentro do Electron (ver scripts/tap-test.mjs). Valida a leitura de rede (nível readonly) contra um servidor local.
import { app, BrowserWindow } from 'electron'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NetworkTap } from '../../src/main/networkTap'
import { AccountStore } from '../../src/main/accountStore'
import { manifestSchema } from '../../src/shared/manifest.schema'

const results: boolean[] = []
const check = (name: string, pass: boolean, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

app.whenReady().then(async () => {
  const srv = createServer((req, res) => {
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html')
      res.end(`<body><script>
        window.__marker = 'pagina-intacta';
        fetch('/api/player/123/box?token=SEGREDO').then(r => r.json());
        fetch('/api/text').then(r => r.text());
      </script></body>`)
    } else if (req.url?.startsWith('/api/player')) {
      res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ gold: 987654, email: 'segredo@x.com', box: [{ id: 1, shiny: false }] }))
    } else { res.setHeader('content-type', 'text/plain'); res.end('nao e json') }
  })
  await new Promise<void>(r => srv.listen(0, '127.0.0.1', () => r()))
  const origin = `http://127.0.0.1:${(srv.address() as { port: number }).port}`
  const m = manifestSchema.safeParse({ schema: 1, id: 'fake', name: 'Fake', origins: [origin], startUrl: origin + '/', limits: { maxAccounts: 1 }, offline: { kind: 'none' }, injection: { max: 'assist', default: 'none' } })
  // o schema exige https; para o teste montamos o manifesto à mão
  const manifest = (m.success ? m.data : { schema: 1, id: 'fake', name: 'Fake', origins: [origin], startUrl: origin + '/', limits: { maxAccounts: 1 }, offline: { kind: 'none' }, injection: { max: 'assist', default: 'none' } }) as never

  const dir = mkdtempSync(join(tmpdir(), 'ig-tap-'))
  const box = { isAvailable: () => true, encrypt: (s: string) => Buffer.from(s), decrypt: (b: Buffer) => b.toString() }
  const store = new AccountStore(join(dir, 'd'), box)
  const tap = new NetworkTap(store, join(dir, 'fx'))

  // nível none: nada é gravado
  const w1 = new BrowserWindow({ show: false })
  tap.attach(w1.webContents, manifest)
  await w1.loadURL(origin + '/'); await sleep(800); tap.flush()
  check('nível none: nada gravado e debugger desligado', !existsSync(join(dir, 'fx', 'fake.json')) && !w1.webContents.debugger.isAttached())

  // nível readonly
  store.setInjectionLevel('fake', 'readonly'); tap.refresh()
  check('readonly liga a leitura', w1.webContents.debugger.isAttached())
  await w1.loadURL(origin + '/'); await sleep(1200); tap.flush()
  const file = join(dir, 'fx', 'fake.json')
  const txt = existsSync(file) ? readFileSync(file, 'utf8') : ''
  check('grava o endpoint normalizado, sem query', txt.includes('GET /api/player/:id/box') && !txt.includes('SEGREDO'))
  check('grava só a estrutura, nunca valores', txt.includes('"gold": "number"') && !txt.includes('987654') && !txt.includes('segredo@x.com'))
  check('ignora resposta que não é JSON', !txt.includes('/api/text'))
  check('a página não foi alterada', await w1.webContents.executeJavaScript('window.__marker') === 'pagina-intacta')

  // voltar para none desliga
  store.setInjectionLevel('fake', 'none'); tap.refresh()
  check('voltar a none desliga a leitura', !w1.webContents.debugger.isAttached())

  srv.close()
  console.log(results.every(Boolean) ? 'TUDO OK' : 'HOUVE FALHAS')
  app.exit(results.every(Boolean) ? 0 : 1)
})

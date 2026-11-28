// Roda dentro do Electron (ver scripts/fill-test.mjs). Valida o script REAL de preenchimento contra páginas-fixture.
import { app, BrowserWindow } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildFillScript, buildProbeScript, selectorsOf } from '../../src/main/loginFill'

// aspas, crase, ${} e </script>: tudo que quebraria uma concatenação ingênua. (Quebra de linha não vale: o <input> a remove.)
const USER = 'meu"user'
const PASS = "pa'ss`${x}</script>word"
const results: boolean[] = []
const check = (name: string, pass: boolean, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }

const sel = (id: string) => { const [userSelector, passSelector] = selectorsOf(JSON.parse(readFileSync(join(process.cwd(), 'servers', 'builtin', `${id}.json`), 'utf8')).login); return { userSelector, passSelector } }

const TRACK = `<script>
  window.__events = []; window.__submitted = false; window.__clicked = false;
  document.addEventListener('input', e => window.__events.push('input:' + (e.target.id || e.target.type)), true);
  document.addEventListener('submit', e => { window.__submitted = true; e.preventDefault() }, true);
  document.addEventListener('click', () => { window.__clicked = true }, true);
</script>`

// Formato do IO: 3 formulários, o de cadastro repete autocomplete=username
const IO = `<body>${TRACK}
  <form><input id="login-id" type="text" autocomplete="username"><input id="login-senha" type="password" autocomplete="current-password">
    <input type="hidden" name="cf-turnstile-response" id="cf" value=""><button id="entrar" type="submit">Log in</button></form>
  <form><input id="esq-email" type="email" autocomplete="email"></form>
  <form><input id="cad-nick" type="text" autocomplete="username"><input id="cad-email" type="email" autocomplete="email">
    <input id="cad-senha" type="password" autocomplete="new-password"><input id="cad-senha2" type="password" autocomplete="new-password"></form></body>`

// Formato do PIW/BR: sem ids; cadastro com o mesmo autocomplete=username
const PIW = `<body>${TRACK}
  <form id="reg"><input id="reg-user" type="text" autocomplete="username"><input id="reg-pass" type="password" autocomplete="new-password"></form>
  <form id="login"><input id="u" type="text" autocomplete="username" placeholder="Email or username">
    <input id="p" type="password" autocomplete="current-password"><input type="hidden" name="cf-turnstile-response" id="cf" value="">
    <button type="submit">Entrar</button></form></body>`

async function run(win: BrowserWindow, html: string, s: { userSelector: string; passSelector: string }, pre?: string) {
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  const wc = win.webContents
  if (pre) await wc.executeJavaScript(pre)
  const probe = await wc.executeJavaScriptInIsolatedWorld(1001, [{ code: buildProbeScript(s.userSelector, s.passSelector) }])
  const filled = await wc.executeJavaScriptInIsolatedWorld(1001, [{ code: buildFillScript(s.userSelector, s.passSelector, USER, PASS) }])
  const dom = await wc.executeJavaScript(`({ v: Object.fromEntries([...document.querySelectorAll('input')].map(i => [i.id || i.name, i.value])),
    submitted: window.__submitted, clicked: window.__clicked, events: window.__events })`)
  return { probe, filled, dom }
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })

  const io = await run(win, IO, sel('pokeidleio'))
  check('IO: formulário detectado', io.probe.form === true)
  check('IO: usuário e senha preenchidos', io.dom.v['login-id'] === USER && io.dom.v['login-senha'] === PASS)
  check('IO: cadastro e esqueci-senha intocados', !io.dom.v['cad-nick'] && !io.dom.v['cad-senha'] && !io.dom.v['esq-email'])
  check('IO: Turnstile intocado', io.dom.v['cf'] === '')
  check('IO: não enviou nem clicou', io.dom.submitted === false && io.dom.clicked === false)
  check('IO: disparou input nos dois campos', io.dom.events.includes('input:login-id') && io.dom.events.includes('input:login-senha'))

  for (const id of ['idleworld', 'idlebr']) {
    const r = await run(win, PIW, sel(id))
    check(`${id}: preencheu o formulário de login, não o de cadastro`, r.dom.v['u'] === USER && r.dom.v['p'] === PASS && !r.dom.v['reg-user'] && !r.dom.v['reg-pass'])
    check(`${id}: Turnstile intocado, sem envio nem clique`, r.dom.v['cf'] === '' && !r.dom.submitted && !r.dom.clicked)
  }

  // Sigma: sem seletores conhecidos; modo auto acha o formulário de login e ignora o de cadastro (2 senhas) e o de recuperação.
  const SIGMA = '<body>' + TRACK + '<form id="reg"><input id="r-nick" type="text"><input id="r-email" type="email"><input id="r-p1" type="password"><input id="r-p2" type="password"></form>'
    + '<form id="forgot"><input id="f-email" type="email"></form>'
    + '<form id="login"><input id="s-user" type="text"><input id="s-pass" type="password"><input type="hidden" id="cf" value=""><button type="submit">Entrar</button></form></body>'
  const sg = await run(win, SIGMA, sel('sigma'))
  check('sigma (auto): preencheu o login, não o cadastro nem o esqueci-senha', sg.dom.v['s-user'] === USER && sg.dom.v['s-pass'] === PASS && !sg.dom.v['r-nick'] && !sg.dom.v['r-email'] && !sg.dom.v['r-p1'] && !sg.dom.v['r-p2'] && !sg.dom.v['f-email'])
  check('sigma (auto): sem envio, clique nem captcha', !sg.dom.submitted && !sg.dom.clicked && sg.dom.v['cf'] === '')
  const sgOnlyReg = await run(win, '<body><form><input type="text"><input type="password"><input type="password"></form></body>', sel('sigma'))
  check('sigma (auto): só cadastro na tela => não preenche nada', sgOnlyReg.probe.form === false && sgOnlyReg.filled === false)

  const pre = await run(win, PIW, sel('idleworld'), `document.getElementById('u').value = 'ja-digitado'`)
  check('não sobrescreve valor já digitado', pre.dom.v['u'] === 'ja-digitado' && pre.dom.v['p'] === PASS)

  const hidden = await run(win, IO.replace('<form><input id="login-id"', '<form style="display:none"><input id="login-id"'), sel('pokeidleio'))
  check('formulário de login ESCONDIDO: probe falso e nada preenchido', hidden.probe.form === false && hidden.filled === false && !hidden.dom.v['login-id'] && !hidden.dom.v['login-senha'])

  const none = await run(win, '<body><p>sem formulário</p></body>', sel('pokeidleio'))
  check('sem formulário: probe falso e nada quebra', none.probe.form === false && none.filled === false)

  console.log(results.every(Boolean) ? 'TUDO OK' : 'HOUVE FALHAS')
  app.exit(results.every(Boolean) ? 0 : 1)
})

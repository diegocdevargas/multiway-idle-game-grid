import { INJECTION_ORDER, err, ok, type InjectionLevel, type Result } from '../shared/types'
import type { ServerManifest } from '../shared/manifest.schema'

export const atLeast = (level: InjectionLevel, min: InjectionLevel): boolean =>
  INJECTION_ORDER.indexOf(level) >= INJECTION_ORDER.indexOf(min)

/** O usuário só liga até o teto do manifesto; sem bloco `login` não há o que preencher. */
export function validateInjection(srv: ServerManifest | undefined, level: unknown): Result<InjectionLevel> {
  if (!srv) return err('servidor desconhecido')
  if (typeof level !== 'string' || !INJECTION_ORDER.includes(level as InjectionLevel)) return err('nível inválido')
  const lv = level as InjectionLevel
  if (!atLeast(srv.injection.max, lv)) return err(`${srv.name}: o nível máximo permitido é "${srv.injection.max}"`)
  if (atLeast(lv, 'login') && !srv.login) return err(`${srv.name}: sem adaptador de login`)
  return ok(lv)
}

export interface Probe { form: boolean; userEmpty: boolean; passEmpty: boolean }

export function decideFill(level: InjectionLevel, hasCredentials: boolean, probe: Probe): boolean {
  return atLeast(level, 'login') && hasCredentials && probe.form && (probe.userEmpty || probe.passEmpty)
}

/** Valor especial no lugar dos seletores: acha sozinho o formulário de login (um único campo de senha visível). */
export const AUTO = '@auto'
export const selectorsOf = (l: { userSelector?: string; passSelector?: string; auto?: boolean }): [string, string] =>
  l.auto || !l.userSelector || !l.passSelector ? [AUTO, AUTO] : [l.userSelector, l.passSelector]

/**
 * Trecho de JS que define `vis`, `u` e `p`. Só conta como tela de login se os campos estiverem VISÍVEIS
 * (SPAs costumam esconder o formulário em vez de removê-lo). No modo auto ignora cadastro (2+ senhas visíveis)
 * e campos de senha nova, e usa como usuário o último campo de texto/e-mail antes da senha, no mesmo formulário.
 */
function locate(userSel: string, passSel: string): string {
  const vis = 'const vis = el => !!el && (el.checkVisibility ? el.checkVisibility() : true);'
  if (userSel === AUTO) {
    return `${vis}
    let u = null, p = null;
    for (const c of document.querySelectorAll('input[type=password]')) {
      if (!vis(c) || c.autocomplete === 'new-password') continue;
      const scope = c.form || document;
      if ([...scope.querySelectorAll('input[type=password]')].filter(vis).length !== 1) continue;
      const before = [...scope.querySelectorAll('input')].filter(i => vis(i) && ['text', 'email', ''].includes(i.type) && (i.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING));
      if (before.length) { u = before[before.length - 1]; p = c; break; }
    }`
  }
  return `${vis}
    const u = document.querySelector(${JSON.stringify(userSel)}), p = document.querySelector(${JSON.stringify(passSel)});`
}

/** Lê só a presença do formulário e se os campos estão vazios. Não altera nada. */
export function buildProbeScript(userSel: string, passSel: string): string {
  return `(() => { ${locate(userSel, passSel)}
    const ok = vis(u) && vis(p);
    return { form: ok, userEmpty: ok && !u.value, passEmpty: ok && !p.value } })()`
}

/**
 * Preenche SOMENTE usuário e senha, só os campos vazios, pelo setter nativo (frameworks controlados enxergam).
 * Nunca clica em enviar e nunca toca no captcha. Credenciais entram por JSON.stringify, nunca por concatenação.
 */
export function buildFillScript(userSel: string, passSel: string, user: string, pass: string): string {
  return `(() => {
    ${locate(userSel, passSel)}
    if (!vis(u) || !vis(p)) return false;
    const set = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    if (!u.value) set(u, ${JSON.stringify(user)});
    if (!p.value) set(p, ${JSON.stringify(pass)});
    return true;
  })()`
}

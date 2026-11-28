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

/** Lê só a presença do formulário e se os campos estão vazios. Não altera nada. */
export function buildProbeScript(userSel: string, passSel: string): string {
  // Só conta como tela de login se os campos estiverem VISÍVEIS: SPAs costumam esconder o formulário em vez de removê-lo.
  return `(() => { const vis = el => !!el && (el.checkVisibility ? el.checkVisibility() : true);
    const u = document.querySelector(${JSON.stringify(userSel)}), p = document.querySelector(${JSON.stringify(passSel)});
    const ok = vis(u) && vis(p);
    return { form: ok, userEmpty: ok && !u.value, passEmpty: ok && !p.value } })()`
}

/**
 * Preenche SOMENTE usuário e senha, só os campos vazios, pelo setter nativo (frameworks controlados enxergam).
 * Nunca clica em enviar e nunca toca no captcha. Credenciais entram por JSON.stringify, nunca por concatenação.
 */
export function buildFillScript(userSel: string, passSel: string, user: string, pass: string): string {
  return `(() => {
    const u = document.querySelector(${JSON.stringify(userSel)}), p = document.querySelector(${JSON.stringify(passSel)});
    const vis = el => !!el && (el.checkVisibility ? el.checkVisibility() : true);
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

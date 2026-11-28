/** Cor e ícone de cada grupo (servidor), para reconhecer o grupo de cada conta rapidamente. O ícone sempre acompanha a cor (não depender só de cor). */
export interface ServerStyle { color: string; icon: string }

// Paleta com bom contraste sobre o fundo escuro e distinguível entre si.
const PALETTE = ['#4da3ff', '#3ddc84', '#ff9f43', '#c58bff', '#ff6b9d', '#2ed3c6', '#f1c40f', '#ff6b6b']

const hash = (s: string): number => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }

export function styleOf(m: { id: string; name: string; color?: string; icon?: string }): ServerStyle {
  const color = m.color && /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : PALETTE[hash(m.id) % PALETTE.length]!
  const icon = m.icon?.trim() || m.name.trim().slice(0, 2).toUpperCase()
  return { color, icon }
}

/** Move `id` para antes/depois de `targetId`. Devolve a nova ordem (ids desconhecidos ou iguais não mudam nada). */
export function moveId(order: string[], id: string, targetId: string, after: boolean): string[] {
  if (id === targetId || !order.includes(id) || !order.includes(targetId)) return order
  const rest = order.filter(x => x !== id)
  const at = rest.indexOf(targetId) + (after ? 1 : 0)
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}

/** A nova ordem tem de ser uma permutação exata das contas existentes (nada some, nada aparece). */
export function isPermutation(next: string[], current: string[]): boolean {
  return next.length === current.length && new Set(next).size === next.length && next.every(x => current.includes(x))
}

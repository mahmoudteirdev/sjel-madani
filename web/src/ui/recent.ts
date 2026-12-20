// عمليات البحث الأخيرة: آخر 10 على الجهاز (قرار المستخدم)، مع «مسح السجل». Each signed-in user has their own list.

export interface Recent {
  q: string
  smart: boolean
  kind: 'name' | 'id'
  total: number
  at: number
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

let KEY = 'sjel.recent'
/** Whose list is read and written from now on (step 6g). The list from before accounts belonged to nobody: dropped. */
export function setRecentOwner(userId: string, store: Store = localStorage) {
  store.removeItem('sjel.recent')
  KEY = `sjel.recent.${userId}`
}
export const MAX_RECENT = 10

const valid = (r: unknown): r is Recent => {
  const x = r as Recent
  return !!x && typeof x.q === 'string' && typeof x.smart === 'boolean' && (x.kind === 'name' || x.kind === 'id')
    && typeof x.total === 'number' && typeof x.at === 'number'
}

export function loadRecent(store: Store = localStorage): Recent[] {
  try {
    const v: unknown = JSON.parse(store.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter(valid).slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

/** يضيف البحث في الأعلى، ويزيل تكراره السابق (نفس النص والوضع)، ويُبقي آخر 10. */
export function addRecent(r: Recent, store: Store = localStorage): Recent[] {
  const list = [r, ...loadRecent(store).filter(x => !(x.q === r.q && x.smart === r.smart))].slice(0, MAX_RECENT)
  store.setItem(KEY, JSON.stringify(list))
  return list
}

export function clearRecent(store: Store = localStorage): Recent[] {
  store.removeItem(KEY)
  return []
}

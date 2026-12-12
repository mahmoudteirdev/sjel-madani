// السمة الفاتحة/الداكنة: data-theme على الجذر، وتُحفظ على الجهاز (ليست بيانات شخصية).
export type Theme = 'light' | 'dark'
const KEY = 'sjel.theme'

export function initialTheme(): Theme {
  const saved = localStorage.getItem(KEY)
  if (saved === 'light' || saved === 'dark') return saved
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  localStorage.setItem(KEY, t)
}

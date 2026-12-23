const fs = require('node:fs')
const path = require('node:path')
const plugin = require('tailwindcss/plugin')

// The colours are read from the web's tokens, so the two never drift apart.
const css = fs.readFileSync(path.join(__dirname, '../web/src/design-system/tokens.css'), 'utf8')
const theme = selector => {
  const start = css.indexOf(selector)
  const body = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/(--[\w-]+): ([^;]+);/g)].filter(m => !m[1].startsWith('--shadow')).map(m => [m[1], m[2]]))
}
const light = theme('[data-theme="light"]')
const dark = theme('\n[data-theme="dark"]')

module.exports = {
  content: ['./src/**/*.tsx'],
  presets: [require('nativewind/preset')],
  theme: {
    colors: { transparent: 'transparent', ...Object.fromEntries(Object.keys(light).map(k => [k.slice(2), `var(${k})`])) },
    // The web's scale: nothing smaller than 12.
    fontSize: { xs: ['12px', '18px'], sm: ['13px', '22px'], md: ['14px', '24px'], lg: ['16px', '26px'], xl: ['20px', '30px'], '2xl': ['24px', '34px'] },
    fontFamily: { sans: 'IBM Plex Sans Arabic', mono: 'JetBrains Mono' },
    borderRadius: { sm: '6px', md: '8px', lg: '12px', full: '9999px' },
  },
  plugins: [plugin(({ addBase }) => addBase({ ':root': light, '@media (prefers-color-scheme: dark)': { ':root': dark } }))],
}

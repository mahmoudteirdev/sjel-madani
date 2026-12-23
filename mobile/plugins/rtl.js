// The app is Arabic only: right to left from the first start, whatever the phone's language.
// (I18nManager.forceRTL from JavaScript would only show from the second start on.)
const { withMainApplication } = require('expo/config-plugins')

module.exports = config => withMainApplication(config, c => {
  const at = '    super.onCreate()\n'
  if (c.modResults.contents.includes('forceRTL')) return c
  if (!c.modResults.contents.includes(at)) throw new Error('rtl.js: MainApplication.onCreate not found')
  c.modResults.contents = c.modResults.contents.replace(at, `${at}    com.facebook.react.modules.i18nmanager.I18nUtil.instance.forceRTL(this, true)\n`)
  return c
})

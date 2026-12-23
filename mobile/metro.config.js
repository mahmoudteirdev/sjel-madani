const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')
const { withNativeWind } = require('nativewind/metro')

const config = getDefaultConfig(__dirname)
// The search and account rules are the web's own files (@web/…). Only its src: the folders above hold the registry itself.
config.watchFolders = [path.join(__dirname, '../web/src')]
config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules')]

module.exports = withNativeWind(config, { input: './global.css', inlineRem: 16 })

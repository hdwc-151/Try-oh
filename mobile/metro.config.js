const { getDefaultConfig } = require('expo/metro-config')
const path = require('node:path')

const config = getDefaultConfig(__dirname)

// Mobile consumes shared TypeScript modules from the repository root.
config.watchFolders = [path.resolve(__dirname, '..')]

// Giới hạn worker để tránh OOM khi bundle lớn
config.maxWorkers = 2

module.exports = config

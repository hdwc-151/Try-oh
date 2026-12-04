const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

// Giới hạn worker để tránh OOM khi bundle lớn
config.maxWorkers = 2
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, 'node_modules'),
  ...(config.resolver.nodeModulesPaths ?? []),
]

const projectRoot = path.resolve(__dirname, '..')

config.watchFolders = [
  path.resolve(projectRoot, 'src/features/outfits/recommendation'),
  path.resolve(projectRoot, 'src/types'),
  path.resolve(projectRoot, 'src/shared/wardrobe'),
  path.resolve(projectRoot, 'src/shared/account'),
  path.resolve(projectRoot, 'server/garments'),
]

config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  '@recommendation': path.resolve(projectRoot, 'src/features/outfits/recommendation'),
}

module.exports = config

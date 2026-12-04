import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const packages = [
  'src/plugins/camera-exposure',
  'server/plugins/reference-image-encoder',
  'mobile/src/plugins/wardrobe-insights',
]
for (const directory of packages) {
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'test'], {
    cwd: path.join(root, directory), stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

import { createHash } from 'node:crypto'
import { cp, copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageDirs = [
  'src/plugins/camera-exposure',
  'server/plugins/reference-image-encoder',
  'mobile/src/plugins/wardrobe-insights',
]
const packages = await Promise.all(packageDirs.map(async (path) => ({
  path,
  manifest: JSON.parse(await readFile(resolve(root, path, 'package.json'), 'utf8')),
})))
const versions = new Set(packages.map(({ manifest }) => manifest.version))
if (versions.size !== 1) throw new Error(`Plugin versions must match: ${[...versions].join(', ')}`)

const version = packages[0].manifest.version
const destination = resolve(root, 'releases', 'plugins', `v${version}`)
await mkdir(destination, { recursive: true })

const stagingRoot = await mkdtemp(join(tmpdir(), 'tryoh-plugins-'))
try {
  for (const { path, manifest } of packages) {
    const packageRoot = resolve(root, path)
    const compiler = resolve(root, 'node_modules/typescript/bin/tsc')
    const build = spawnSync(process.execPath, [compiler, '-p', 'tsconfig.build.json'], {
      cwd: packageRoot,
      encoding: 'utf8',
      stdio: 'inherit',
    })
    if (build.error) throw build.error
    if (build.status !== 0) throw new Error(`TypeScript build failed in ${path} (exit ${build.status})`)

    const stage = join(stagingRoot, manifest.name.replace(/^@/, '').replace('/', '-'))
    const packageStage = join(stage, 'package')
    await mkdir(packageStage, { recursive: true })
    await copyFile(join(packageRoot, 'package.json'), join(packageStage, 'package.json'))
    await copyFile(join(packageRoot, 'README.md'), join(packageStage, 'README.md'))
    await cp(join(packageRoot, 'dist'), join(packageStage, 'dist'), { recursive: true })

    const filename = `${manifest.name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`
    const archive = resolve(destination, filename)
    const result = spawnSync('tar', ['-czf', archive, '-C', stage, 'package'], {
      cwd: root,
      encoding: 'utf8',
      stdio: 'inherit',
    })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`Tarball creation failed for ${filename} (exit ${result.status})`)
  }

  const names = packages.map(({ manifest }) => `${manifest.name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`).sort()
  const checksums = await Promise.all(names.map(async (name) => {
    const data = await readFile(resolve(destination, name))
    return `${createHash('sha256').update(data).digest('hex')}  ${name}`
  }))
  await writeFile(resolve(destination, 'SHA256SUMS.txt'), `${checksums.join('\n')}\n`, 'utf8')
  console.log(`Packed ${names.length} Try-oh plugins into releases/plugins/v${version}`)
} finally {
  await rm(stagingRoot, { recursive: true, force: true })
}

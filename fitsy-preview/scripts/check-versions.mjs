import { spawnSync } from 'node:child_process'

const run = (...args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
const git = (...args) => {
  const result = run(...args)
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'Git failed: ' + args[0])
  return result.stdout
}
const revision = process.argv[2] ?? 'HEAD'
const oid = git('rev-parse', '--verify', '--end-of-options', revision + '^{commit}').trim()
const bases = new Set()
for (const ref of ['refs/heads/main', 'refs/remotes/origin/main']) {
  const value = run('rev-parse', '--verify', ref)
  if (value.status === 0) bases.add(value.stdout.trim())
}
if (!bases.size) throw new Error('No local main or cached origin/main is available for comparison.')
const entries = value => value.split('\0').filter(Boolean)
const dir = 'supabase/migrations'
for (const base of bases) {
  const merged = run('merge-tree', '-z', '--write-tree', '--name-only', '--no-messages', base, oid)
  const [tree, ...conflicts] = entries(merged.stdout)
  if (merged.status !== 0) throw new Error('Cannot merge with local base ' + base.slice(0, 8) + ': ' + (conflicts.join(', ') || merged.stderr.trim()))
  const paths = entries(git('ls-tree', '-rz', '--name-only', tree, '--', dir))
  const versions = new Map()
  for (const file of paths) {
    const match = /^supabase\/migrations\/(\d+)_.*\.sql$/.exec(file)
    if (!match) continue
    const version = Number(match[1])
    if (versions.has(version)) throw new Error('Duplicate migration ' + version + ': ' + versions.get(version) + ' and ' + file)
    versions.set(version, file)
  }
  const changed = entries(git('diff', '--name-only', '-z', '--no-renames', '--diff-filter=MDT', base, tree, '--', dir)).filter(name => name.endsWith('.sql'))
  if (changed.length) throw new Error('Published migrations changed: ' + changed.join(', '))
  for (const prefix of ['', 'mobile/']) {
    const manifest = prefix + 'package.json'
    const lock = prefix + 'package-lock.json'
    const manifests = entries(git('ls-tree', '-z', '--name-only', tree, '--', manifest, lock))
    if (!manifests.length) continue
    if (manifests.length !== 2) throw new Error('Expected a matching ' + lock + ' for ' + manifest)
    const json = file => JSON.parse(git('show', tree + ':' + file))
    const pkg = json(manifest)
    const root = json(lock).packages?.['']
    if (!root || root.name !== pkg.name || root.version !== pkg.version) throw new Error('Lockfile identity mismatch: ' + lock)
    for (const field of ['dependencies','devDependencies','optionalDependencies','peerDependencies']) {
      const sorted = obj => Object.entries(obj ?? {}).sort(([a],[b]) => a.localeCompare(b))
      if (JSON.stringify(sorted(pkg[field])) !== JSON.stringify(sorted(root[field]))) throw new Error(lock + ' does not match ' + manifest + ' (' + field + ')')
    }
  }
}
console.log('Version check passed at ' + oid.slice(0, 12) + ' against ' + bases.size + ' local main baseline(s).')
if (process.argv[3] === '--before-push' && git('ls-tree', '-z', '--name-only', oid, '--', 'scripts/verify-before-push.mjs')) {
  if (git('rev-parse','HEAD').trim() !== oid) throw new Error('Check out the outgoing branch so the sandbox tests its actual commit.')
  const npm = process.platform === 'win32' ? ['cmd.exe', ['/d','/c','npm run verify:push']] : ['npm', ['run','verify:push']]
  const tested = spawnSync(npm[0], npm[1], { stdio: 'inherit' })
  if (tested.error) throw tested.error
  if (tested.status !== 0) throw new Error('Sandbox checks failed for the outgoing revision.')
}

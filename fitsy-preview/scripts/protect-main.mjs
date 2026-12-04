import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = process.cwd()
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim()
const common = path.resolve(root, git('rev-parse', '--git-common-dir'))
const hooks = path.join(common, 'fitsy-main-guard')
const source = fileURLToPath(new URL('../.githooks/', import.meta.url))
const names = ['pre-commit', 'pre-push', 'reference-transaction', 'check-versions.mjs']
const template = name => name === 'check-versions.mjs' ? fileURLToPath(new URL('./check-versions.mjs', import.meta.url)) : path.join(source, name)
const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--status')) throw new Error('Usage: npm run protect:main [-- --status]')
let previous
try { previous = git('config', '--get', 'core.hooksPath') } catch (error) { if (error.status !== 1) throw error }
const normalized = value => path.resolve(root, value).replaceAll('\\','/').replace(/\/$/,'')
const managed = previous && normalized(previous) === normalized(hooks)
if (args.includes('--status')) {
  if (!managed || !names.every(name => existsSync(path.join(hooks, name)) && readFileSync(path.join(hooks, name), 'utf8').replace(/\r\n/g, '\n') === readFileSync(template(name), 'utf8').replace(/\r\n/g, '\n'))) {
    throw new Error('Fitsy main guard is not active or is out of date in this clone.')
  }
  console.log('Verified local main guard in ' + root)
} else {
  if (previous && !managed) throw new Error('Existing core.hooksPath: ' + previous + '. Keep its hooks and integrate the Fitsy guards manually.')
  const standard = path.join(common, 'hooks')
  if (!managed && existsSync(standard) && readdirSync(standard).some(name => !name.endsWith('.sample') && !name.startsWith('.'))) {
    throw new Error('Existing local Git hooks detected. Integrate the three .githooks scripts with your current hooks first.')
  }
  if (!managed && existsSync(hooks) && readdirSync(hooks).length) throw new Error('An unmanaged hooks directory already exists: ' + hooks)
  mkdirSync(hooks, { recursive: true })
  for (const name of names) {
    const target = path.join(hooks, name)
    writeFileSync(target, readFileSync(template(name), 'utf8').replace(/\r\n/g, '\n'), { mode: 0o755 })
    chmodSync(target, 0o755)
  }
  git('config', '--local', 'core.hooksPath', normalized(hooks))
  console.log('Enabled local main guard in ' + root + '. The hooks stay active when you change branches.')
}

import { execFileSync, spawnSync } from 'node:child_process'
const execute = (binary, args) => {
  const result = spawnSync(binary, args, { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const revision = git('rev-parse','HEAD')
const checkTree = () => {
  if (git('status','--porcelain=v1','--untracked-files=normal') || git('rev-parse','HEAD') !== revision) {
    throw new Error('The files being tested differ from the committed revision. Commit or set aside pending work, then verify this branch again.')
  }
}
checkTree()
execute(process.execPath, ['scripts/check-versions.mjs'])
const npm = (...args) => execute(process.execPath, [process.env.npm_execpath, ...args])
npm('test')
npm('run', 'build')
npm('run', 'smoke')
npm('--prefix', 'mobile', 'run', 'check')
checkTree()
console.log('Verified committed code at ' + revision)

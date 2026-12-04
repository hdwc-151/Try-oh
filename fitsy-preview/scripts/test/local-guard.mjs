import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

test('local main protection covers direct commits, ref updates and pushes but permits feature branches and reviewed fast-forwards', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'fitsy-guard-'))
  const repo = path.join(temp, 'work')
  const remote = path.join(temp, 'local-only.git')
  const empty = path.join(temp, 'empty-template')
  const installer = fileURLToPath(new URL('../protect-main.mjs', import.meta.url))
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(temp,'no-global-config'), GIT_TERMINAL_PROMPT: '0' }
  // Git can export these while a developer invokes npm inside a Git hook.
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[name]
  mkdirSync(repo)
  mkdirSync(empty)
  const call = (command, args, cwd = repo) => spawnSync(command, args, { cwd, env, encoding: 'utf8' })
  const git = (...args) => {
    const result = call('git', args)
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }
  const denied = args => {
    const result = call('git', args)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Fitsy:/)
  }
  try {
    git('init', '-b', 'main', '--template=' + empty)
    git('config', 'user.name', 'Sandbox')
    git('config', 'user.email', 'sandbox@invalid.test')
    git('init', '--bare', '-b', 'main', '--template=' + empty, remote)
    git('remote', 'add', 'origin', remote)
    git('commit', '--allow-empty', '-m', 'baseline')
    git('push', '-u', 'origin', 'main')
    const base = git('rev-parse', 'main')
    const guard = () => call(process.execPath, [installer])
    const installed = guard()
    assert.equal(installed.status, 0, installed.stderr)
    assert.equal(guard().status, 0)
    assert.equal(call(process.execPath, [installer, '--status']).status, 0)
    denied(['commit', '--allow-empty', '-m', 'direct'])
    git('switch', '-c', 'feature/example')
    mkdirSync(path.join(repo, 'scripts'))
    const manifest = { name: 'test-fitsy', version: '0.0.0', scripts: { 'verify:push': 'node scripts/verify-before-push.mjs' } }
    writeFileSync(path.join(repo,'package.json'), JSON.stringify(manifest))
    writeFileSync(path.join(repo,'package-lock.json'), JSON.stringify({ packages: { '': { name: manifest.name, version: manifest.version } } }))
    writeFileSync(path.join(repo,'scripts/verify-before-push.mjs'), "import { writeFileSync } from 'node:fs'; writeFileSync('.git/verified-feature', 'yes')")
    git('add', '.')
    git('commit', '-m', 'feature')
    const feature = git('rev-parse', 'HEAD')
    denied(['update-ref', 'refs/heads/main', feature, base])
    denied(['push', 'origin', 'HEAD:refs/heads/main'])
    denied(['push', 'origin', ':refs/heads/main'])
    assert.equal(existsSync(path.join(repo,'.git/verified-feature')), false)
    git('push', 'origin', 'feature/example')
    assert.equal(existsSync(path.join(repo,'.git/verified-feature')), true)
    git('--git-dir=' + remote, '-c', 'core.hooksPath=' + empty, 'update-ref', 'refs/heads/main', feature, base)
    git('fetch', 'origin')
    git('switch', 'main')
    git('merge', '--ff-only', 'origin/main')
    assert.equal(git('rev-parse', 'main'), feature)
    git('config', '--local', '--unset', 'core.hooksPath')
    mkdirSync(path.join(repo, '.git/hooks'), { recursive: true })
    writeFileSync(path.join(repo, '.git/hooks/pre-commit'), '# custom')
    assert.match(guard().stderr, /Existing local Git hooks/)
  } finally { rmSync(temp, { recursive: true, force: true }) }
})

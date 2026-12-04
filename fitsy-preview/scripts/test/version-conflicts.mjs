import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

test('offline merge detects text conflicts, competing migration IDs, edits to prior SQL and dependency drift', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'fitsy-versions-'))
  const env = { ...process.env, GIT_CONFIG_GLOBAL: path.join(dir,'no-global'), GIT_CONFIG_NOSYSTEM: '1' }
  for (const name of ['GIT_DIR','GIT_WORK_TREE','GIT_COMMON_DIR','GIT_INDEX_FILE']) delete env[name]
  const git = (...args) => execFileSync('git', args, { cwd: dir, env, stdio: ['ignore','pipe','pipe'], encoding: 'utf8' }).trim()
  const script = fileURLToPath(new URL('../check-versions.mjs', import.meta.url))
  const check = () => spawnSync(process.execPath, [script], { cwd: dir, env, encoding: 'utf8' })
  const put = (name, value) => writeFileSync(path.join(dir,name), value)
  const save = msg => { git('add','.'); git('commit','-m',msg) }
  try {
    git('init','-b','main')
    git('config','user.name','Sandbox')
    git('config','user.email','sandbox@invalid.test')
    mkdirSync(path.join(dir,'supabase/migrations'), { recursive: true })
    put('README.md','baseline\n')
    put('supabase/migrations/001_first.sql','select 1;\n')
    const identity = { name: 'fixture', version: '1.0.0' }
    put('package.json', JSON.stringify(identity))
    put('package-lock.json', JSON.stringify({ packages: { '': identity } }))
    save('base')
    const base = git('rev-parse','HEAD')
    git('switch','-c','feature')
    put('supabase/migrations/002_feature.sql','select 2;\n')
    save('feature migration')
    assert.equal(check().status, 0)
    git('switch','main')
    put('supabase/migrations/002_team.sql','select 3;\n')
    put('README.md','product\n')
    save('team migration')
    git('switch','feature')
    assert.match(check().stderr,/Duplicate migration 2/)
    put('README.md','extension\n')
    save('edit same line')
    assert.match(check().stderr,/README.md/)
    git('switch','-c','history',base)
    put('supabase/migrations/001_first.sql','select 9;\n')
    save('edit old SQL')
    assert.match(check().stderr,/Published migrations changed/)
    git('switch','-c','lock-drift',base)
    put('package.json', JSON.stringify({ ...identity, dependencies: { expo: '~58.0.0' } }))
    save('unmatched dependency')
    assert.match(check().stderr,/does not match/)
  } finally { rmSync(dir, { recursive:true, force:true }) }
})

import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const root = fileURLToPath(new URL('../../', import.meta.url))
const read = name => readFileSync(path.join(root, name), 'utf8')
const app = JSON.parse(read('mobile/app.json')).expo
const run = (script, env, cwd = root) => spawnSync(process.execPath, [path.join(root, 'scripts', script)], { cwd, env, encoding: 'utf8' })
const config = {
  ...process.env,
  EXPO_PROJECT_ID: app.extra?.eas?.projectId ?? 'abcdef12-1234-4344-8567-123456789abc',
  EXPO_ACCOUNT_OWNER: app.owner ?? 'personal-owner',
  EXPO_PUBLIC_API_URL: 'https://api.fitsy.invalid',
  EXPO_PUBLIC_SUPABASE_URL: 'https://staging.supabase.co',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_' + 'f'.repeat(36),
  EXPO_PUBLIC_BILLING_MODE: 'store',
}

test('main rules name runnable CI jobs and require a PR at the current base', () => {
  const policy = JSON.parse(read('.github/rulesets/main.json'))
  const workflow = read('.github/workflows/ci.yml')
  assert.equal(policy.enforcement, 'active')
  assert.deepEqual(policy.conditions.ref_name, { include: ['refs/heads/main'], exclude: [] })
  assert.deepEqual(policy.bypass_actors, [])
  for (const type of ['deletion', 'non_fast_forward', 'pull_request']) assert(policy.rules.some(rule => rule.type === type))
  const { parameters } = policy.rules.find(rule => rule.type === 'required_status_checks')
  assert.equal(parameters.strict_required_status_checks_policy, true)
  assert.deepEqual(parameters.required_status_checks.map(check => check.context).sort(), ['container', 'mobile', 'research-plan', 'web-api'])
  for (const check of parameters.required_status_checks) assert(workflow.split(/\r?\n/).includes('  ' + check.context + ':'))
})

test('release preflight accepts public config and rejects missing values, insecure URLs and external billing', () => {
  assert.equal(run('check-release.mjs', config).status, 0)
  for (const invalid of [{ EXPO_PROJECT_ID: '' }, { EXPO_PUBLIC_API_URL: 'http://localhost' }, { EXPO_PUBLIC_BILLING_MODE: 'external' }]) {
    assert.notEqual(run('check-release.mjs', { ...config, ...invalid }).status, 0)
  }
})

test('EAS preparation retains profile values and forwards only the approved public fields', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'fitsy-eas-'))
  try {
    mkdirSync(path.join(dir, 'mobile'))
    const fixture = { build: { preview: { env: { ALREADY_CONFIGURED: 'yes' } } }, submit: { production: {} } }
    const target = path.join(dir, 'mobile', 'eas.json')
    writeFileSync(target, JSON.stringify(fixture))
    const child = run('prepare-mobile-release.mjs', { ...config, BUILD_PROFILE: 'preview', BUILD_PLATFORM: 'ios', SUBMIT_BUILD: 'false', SUPABASE_SECRET_KEY: 'test-only-server-value' }, dir)
    assert.equal(child.status, 0, child.stderr)
    const env = JSON.parse(readFileSync(target, 'utf8')).build.preview.env
    assert.equal(env.ALREADY_CONFIGURED, 'yes')
    assert.equal(env.EXPO_PUBLIC_API_URL, config.EXPO_PUBLIC_API_URL)
    assert.equal(env.SUPABASE_SECRET_KEY, undefined)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

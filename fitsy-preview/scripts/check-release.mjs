import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const required = (name, test = value => value.length > 0) => {
  const value = process.env[name]?.trim() ?? ''
  assert(test(value) && !/your[_-]|placeholder|example\.|_xxx/i.test(value), 'Configure ' + name + ' for your own project.')
  return value
}
const https = value => { try { return new URL(value).protocol === 'https:' } catch { return false } }
const app = JSON.parse(readFileSync('mobile/app.json', 'utf8')).expo
assert.equal(app.ios.bundleIdentifier, 'vn.fitsy.app')
assert.equal(app.android.package, 'vn.fitsy.app')
assert.equal(required('EXPO_ACCOUNT_OWNER'), app.owner, 'EAS owner must match the linked Fitsy project.')
assert.equal(required('EXPO_PROJECT_ID', value => /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)), app.extra.eas.projectId, 'EAS project ID must match mobile/app.json.')
required('EXPO_PUBLIC_API_URL', https)
required('EXPO_PUBLIC_SUPABASE_URL', https)
required('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', value => value.startsWith('sb_publishable_') && value.length > 30)
assert.equal(process.env.EXPO_PUBLIC_BILLING_MODE ?? 'store', 'store', 'Store builds must use store billing mode.')
console.info('Release configuration passed; no secret values were printed.')

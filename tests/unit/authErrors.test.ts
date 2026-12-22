import test from 'node:test'
import assert from 'node:assert/strict'
import { loadErrorMessage, roleErrorMessage, signInErrorMessage } from '../../src/authErrors.ts'

test('closing the sign-in window is not an error', () => {
  assert.equal(signInErrorMessage({ code: 'auth/popup-closed-by-user' }), null)
  assert.equal(signInErrorMessage({ code: 'auth/cancelled-popup-request' }), null)
})
test('sign-in errors say what to do and keep the code', () => {
  const cases = {
    'auth/popup-blocked': /Allow pop-ups/,
    'auth/unauthorized-domain': /Authorized domains.*reload/,
    'auth/network-request-failed': /internet connection.*reload/,
    'auth/internal-error': /gave no reason/,
    'auth/operation-not-allowed': /Sign-in method/,
    'auth/something-new': /try again/,
  }
  for (const [code, re] of Object.entries(cases)) {
    const m = signInErrorMessage({ code })!
    assert.match(m, re)
    assert.ok(m.endsWith(`(${code})`))
  }
  for (const odd of [new Error('x'), null, undefined, 'x']) assert.match(signInErrorMessage(odd)!, /unknown error/)
})
test('auth/internal-error blames a blocker only when the Google script failed to load, and shows nothing personal', () => {
  const say = (customData?: unknown) => signInErrorMessage({ code: 'auth/internal-error', message: 'SECRET', customData })!
  assert.match(say({ type: 'error' }), /ad blocker.*apis\.google\.com.*\(auth\/internal-error\)$/)
  for (const other of [undefined, null, {}, { type: 'load' }, { email: 'SECRET', _tokenResponse: { idToken: 'SECRET' } }]) {
    assert.match(say(other), /gave no reason.*\(auth\/internal-error\)$/)
    assert.doesNotMatch(say(other), /blocker|SECRET/)
  }
})
test('load errors never show raw Firebase text', () => {
  const denied = { code: 'permission-denied', message: 'Missing or insufficient permissions.' }
  assert.match(loadErrorMessage(denied, false), /Sign in/)
  assert.match(loadErrorMessage(denied, true), /does not have access/)
  assert.match(loadErrorMessage({ code: 'unavailable' }, true), /connection/)
  assert.match(roleErrorMessage(denied), /access level could not be loaded.*permission-denied/)
})

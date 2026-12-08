import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequireAdmin } from './admin.js'

function response() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
}

test('requires a current database admin role', async () => {
  for (const [rows, expectedStatus] of [[[{ role: 'user' }], 403], [[], 401]]) {
    const middleware = createRequireAdmin({ execute: async () => [rows] })
    const res = response()
    let passedToRoute = false
    await middleware({ user: { id: 8 } }, res, () => { passedToRoute = true })
    assert.equal(passedToRoute, false)
    assert.equal(res.statusCode, expectedStatus)
    assert.equal(typeof res.body.error, 'string')
  }

  const middleware = createRequireAdmin({ execute: async () => [[{ role: 'admin' }]] })
  const res = response()
  let passedToRoute = false
  await middleware({ user: { id: 8 } }, res, () => { passedToRoute = true })
  assert.equal(passedToRoute, true)
})

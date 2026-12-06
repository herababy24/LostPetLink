import assert from 'node:assert/strict'
import test from 'node:test'
import jwt from 'jsonwebtoken'
import { requireAuth } from './auth.js'

const secret = 'unit-test-only-secret-that-is-long-enough'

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

test('rejects requests without a valid bearer token', () => {
  for (const authorization of [undefined, 'Basic token', 'Bearer invalid']) {
    let passedToRoute = false
    const res = response()
    requireAuth({ headers: { authorization }, body: {} }, res, () => { passedToRoute = true })
    assert.equal(passedToRoute, false)
    assert.equal(res.statusCode, 401)
    assert.equal(typeof res.body.error, 'string')
  }
})

test('attaches the verified user before continuing', () => {
  const previousSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = secret
  try {
    const token = jwt.sign({ id: 42, email: 'test@example.invalid' }, secret)
    const req = { headers: { authorization: `Bearer ${token}` } }
    const res = response()
    let passedToRoute = false

    requireAuth(req, res, () => { passedToRoute = true })

    assert.equal(passedToRoute, true)
    assert.equal(req.user.id, 42)
    assert.equal(req.user.email, 'test@example.invalid')
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previousSecret
  }
})

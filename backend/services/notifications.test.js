import assert from 'node:assert/strict'
import test from 'node:test'
import { broadcastReportNotification, persistGlobalReportNotification } from './notifications.js'

test('persists and broadcasts a missing-cat notification for all registered users', async () => {
  const queries = []
  const database = {
    async execute(sql, params) {
      queries.push({ sql, params })
      return [{ affectedRows: 3 }]
    },
  }
  const notification = await persistGlobalReportNotification('lost', 42, 'Cat', database)

  assert.match(queries[0].sql, /SELECT id, 'new_report'.*FROM users/s)
  assert.deepEqual(queries[0].params, [
    'A user has reported a missing cat. Help us find their beloved pet!',
    42,
    null,
  ])
  const events = []
  broadcastReportNotification({ emit: (...args) => events.push(args) }, notification)
  assert.deepEqual(events, [[
    'notification',
    {
      type: 'new_report',
      message: 'A user has reported a missing cat. Help us find their beloved pet!',
      lostPetId: 42,
      foundPetId: null,
    },
  ]])
})

test('uses the dog-specific community notification message', async () => {
  let insertedValues
  await persistGlobalReportNotification('lost', 11, 'Dog', {
    async execute(_sql, params) { insertedValues = params; return [{ affectedRows: 1 }] },
  })
  assert.equal(insertedValues[0], 'A dog has been reported missing in your community. Check the latest report!')
  assert.equal(insertedValues[1], 11)
})

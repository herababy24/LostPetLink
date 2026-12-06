import assert from 'node:assert/strict'
import test from 'node:test'
import { matchNewReport, notifyNearbyReport, scorePair } from './matching.js'

function createFakeDatabase(lost, found, nearbyReports = []) {
  const matches = new Set()
  const notifications = new Set()
  let nextNotificationId = 1
  return {
    matches,
    notifications,
    async execute(sql, values = []) {
      if (sql.startsWith('SELECT * FROM lost_pets WHERE id = ?')) return [[lost]]
      if (sql.startsWith('DELETE m FROM pet_matches')) return [{ affectedRows: 0 }]
      if (sql === "SELECT * FROM found_pets WHERE status = 'Looking for owner'") return [[found]]
      if (sql.startsWith('INSERT IGNORE INTO pet_matches')) {
        const key = `${values[0]}:${values[1]}`
        if (matches.has(key)) return [{ affectedRows: 0 }]
        matches.add(key)
        return [{ affectedRows: 1 }]
      }
      if (sql.startsWith('UPDATE pet_matches SET confidence')) return [{ affectedRows: 1 }]
      if (sql.startsWith('SELECT user_id FROM lost_pets')) {
        return [[{ user_id: lost.user_id }, { user_id: found.user_id }]]
      }
      if (sql.startsWith('INSERT INTO notifications')) {
        const key = `${values[0]}:${values[2]}:${values[3]}`
        if (notifications.has(key)) return [{ affectedRows: 0 }]
        notifications.add(key)
        return [{ affectedRows: 1, insertId: nextNotificationId++ }]
      }
      throw new Error(`Unexpected query in fake database: ${sql}`)
    },
    async query(sql) {
      if (sql.includes('UNION ALL')) return [nearbyReports]
      throw new Error(`Unexpected query in fake database: ${sql}`)
    },
  }
}

test('scores explainable matches and rejects different animal types', () => {
  const lost = {
    pet_type: 'Dog',
    breed: 'Golden Retriever',
    color: 'Golden',
    gender: 'Female',
    description: 'White spot on left paw',
    distinguishing_features: 'Blue collar',
    latitude: 10.52,
    longitude: 123.95,
  }
  const found = {
    pet_type: 'dog',
    breed: 'golden retriever',
    color: 'golden',
    gender: 'female',
    physical_description: 'White spot on left paw',
    additional_notes: 'Blue collar',
    latitude: 10.52,
    longitude: 123.95,
  }

  const result = scorePair(lost, found)
  assert.equal(result.confidence, 100)
  assert.deepEqual(result.reasons, [
    'Same animal type',
    'Breed matches',
    'Color matches',
    'Gender matches',
    'Description details overlap',
    'Locations are within 0 km',
  ])
  assert.equal(scorePair(lost, { ...found, pet_type: 'Cat' }), null)
})

test('matching persists a pair and notifies each owner only once', async () => {
  const lost = {
    id: 11,
    user_id: 21,
    status: 'Missing',
    pet_type: 'Dog',
    breed: 'Golden Retriever',
    color: 'Golden',
    gender: 'Unknown',
    latitude: 10.52,
    longitude: 123.95,
  }
  const found = {
    id: 12,
    user_id: 22,
    status: 'Looking for owner',
    pet_type: 'Dog',
    breed: 'Golden Retriever',
    color: 'Golden',
    gender: 'Unknown',
    latitude: 10.52,
    longitude: 123.95,
  }
  const database = createFakeDatabase(lost, found)
  const events = []
  const io = { to: (room) => ({ emit: (event, payload) => events.push({ room, event, payload }) }) }

  await matchNewReport('lost', lost.id, io, database)
  await matchNewReport('lost', lost.id, io, database)

  assert.deepEqual([...database.matches], ['11:12'])
  assert.deepEqual([...database.notifications].sort(), ['21:11:12', '22:11:12'])
  assert.equal(events.length, 2)
  assert.deepEqual(events.map(({ room }) => room).sort(), ['user:21', 'user:22'])
  assert.ok(events.every(({ event, payload }) => event === 'notification'
    && payload.type === 'possible_match'
    && payload.lostPetId === lost.id
    && payload.foundPetId === found.id))
})

test('inactive reports have their persisted matches cleared', async () => {
  const queries = []
  const database = {
    async execute(sql, values = []) {
      queries.push({ sql, values })
      if (sql.startsWith('SELECT * FROM lost_pets WHERE id = ?')) {
        return [[{ id: 7, status: 'Reunited' }]]
      }
      if (sql === 'DELETE FROM pet_matches WHERE lost_pet_id = ?') return [{ affectedRows: 1 }]
      throw new Error(`Unexpected query in fake database: ${sql}`)
    },
  }
  const io = { to: () => ({ emit: () => assert.fail('Inactive reports must not emit matches') }) }

  await matchNewReport('lost', 7, io, database)

  assert.deepEqual(queries.at(-1), {
    sql: 'DELETE FROM pet_matches WHERE lost_pet_id = ?',
    values: [7],
  })
})

test('nearby notifications persist and emit once per owner and report pair', async () => {
  const lost = {
    id: 31,
    user_id: 41,
    status: 'Missing',
    pet_type: 'Dog',
    latitude: 10.52,
    longitude: 123.95,
    last_seen_location: 'Danao City',
  }
  const nearbyReports = [
    { id: 31, user_id: 41, pet_type: 'Dog', latitude: 10.52, longitude: 123.95, kind: 'lost' },
    { id: 32, user_id: 41, pet_type: 'Dog', latitude: 10.53, longitude: 123.96, kind: 'found' },
    { id: 33, user_id: 42, pet_type: 'Dog', latitude: 10.53, longitude: 123.96, kind: 'found' },
    { id: 34, user_id: 42, pet_type: 'Dog', latitude: 10.54, longitude: 123.97, kind: 'found' },
  ]
  const database = createFakeDatabase(lost, null, nearbyReports)
  const events = []
  const io = { to: (room) => ({ emit: (event, payload) => events.push({ room, event, payload }) }) }

  await notifyNearbyReport('lost', lost.id, io, database)
  await notifyNearbyReport('lost', lost.id, io, database)

  assert.deepEqual([...database.notifications], ['42:31:33'])
  assert.equal(events.length, 1)
  assert.equal(events[0].room, 'user:42')
  assert.equal(events[0].event, 'notification')
  assert.equal(events[0].payload.type, 'nearby_report')
  assert.equal(events[0].payload.lostPetId, lost.id)
  assert.equal(events[0].payload.foundPetId, 33)
})

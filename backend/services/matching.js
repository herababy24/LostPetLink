import pool from '../config/db.js'

const normalize = (value) => String(value || '').trim().toLowerCase()

function haversineKm(lat1, lon1, lat2, lon2) {
  const radians = (degrees) => (degrees * Math.PI) / 180
  const dLat = radians(Number(lat2) - Number(lat1))
  const dLon = radians(Number(lon2) - Number(lon1))
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(Number(lat1))) * Math.cos(radians(Number(lat2))) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function scorePair(lost, found) {
  if (normalize(lost.pet_type) !== normalize(found.pet_type)) return null

  let score = 35
  const reasons = ['Same animal type']
  if (lost.breed && found.breed && normalize(lost.breed) === normalize(found.breed)) {
    score += 20
    reasons.push('Breed matches')
  }
  if (lost.color && found.color && normalize(lost.color) === normalize(found.color)) {
    score += 20
    reasons.push('Color matches')
  }
  if (lost.gender && found.gender && lost.gender !== 'Unknown' && found.gender !== 'Unknown'
    && normalize(lost.gender) === normalize(found.gender)) {
    score += 5
    reasons.push('Gender matches')
  }

  const lostWords = new Set(
    normalize(`${lost.description || ''} ${lost.distinguishing_features || ''}`)
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 3),
  )
  const foundWords = normalize(`${found.physical_description || ''} ${found.additional_notes || ''}`)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3 && lostWords.has(word))
  if (foundWords.length) {
    score += Math.min(10, foundWords.length * 2)
    reasons.push('Description details overlap')
  }

  if (lost.latitude !== null && lost.longitude !== null
    && found.latitude !== null && found.longitude !== null) {
    const distance = haversineKm(lost.latitude, lost.longitude, found.latitude, found.longitude)
    if (distance <= 10) {
      score += 10
      reasons.push(`Locations are within ${Math.round(distance)} km`)
    } else if (distance <= 30) {
      score += 5
      reasons.push('Locations are within 30 km')
    }
  }

  return { confidence: Math.min(score, 100), reasons }
}

export async function notifyNearbyReport(kind, reportId, io, database = pool) {
  const isLost = kind === 'lost'
  const [createdRows] = await database.execute(
    `SELECT * FROM ${isLost ? 'lost_pets' : 'found_pets'} WHERE id = ?`,
    [reportId],
  )
  const created = createdRows[0]
  if (!created || created.latitude === null || created.longitude === null) return

  const [nearbyReports] = await database.query(`
    SELECT id, user_id, pet_type, latitude, longitude, 'lost' AS kind FROM lost_pets
    WHERE status = 'Missing' AND latitude IS NOT NULL AND longitude IS NOT NULL
    UNION ALL
    SELECT id, user_id, pet_type, latitude, longitude, 'found' AS kind FROM found_pets
    WHERE status = 'Looking for owner' AND latitude IS NOT NULL AND longitude IS NOT NULL`)
  const notifiedOwners = new Set()
  for (const nearby of nearbyReports) {
    if (Number(nearby.id) === Number(reportId) && Number(nearby.user_id) === Number(created.user_id)) continue
    if (Number(nearby.user_id) === Number(created.user_id)
      || normalize(nearby.pet_type) !== normalize(created.pet_type)
      || haversineKm(created.latitude, created.longitude, nearby.latitude, nearby.longitude) > 10
      || notifiedOwners.has(Number(nearby.user_id))) continue

    const message = `A ${created.pet_type.toLowerCase()} was reported nearby: ${created[isLost ? 'last_seen_location' : 'location_found']}.`
    const lostId = isLost ? reportId : nearby.kind === 'lost' ? nearby.id : null
    const foundId = !isLost ? reportId : nearby.kind === 'found' ? nearby.id : null
    const [notification] = await database.execute(
      `INSERT INTO notifications (user_id, type, message, related_lost_pet_id, related_found_pet_id)
       SELECT ?, 'nearby_report', ?, ?, ?
       WHERE NOT EXISTS (
         SELECT 1 FROM notifications
         WHERE user_id = ? AND type = 'nearby_report'
           AND related_lost_pet_id <=> ? AND related_found_pet_id <=> ?
       )`,
      [nearby.user_id, message, lostId, foundId, nearby.user_id, lostId, foundId],
    )
    notifiedOwners.add(Number(nearby.user_id))
    if (!notification.affectedRows) continue
    io.to(`user:${nearby.user_id}`).emit('notification', {
      id: notification.insertId,
      type: 'nearby_report', message, lostPetId: lostId, foundPetId: foundId,
    })
  }
}

export async function matchNewReport(kind, reportId, io, database = pool) {
  const isLost = kind === 'lost'
  const [newRows] = await database.execute(
    `SELECT * FROM ${isLost ? 'lost_pets' : 'found_pets'} WHERE id = ?`,
    [reportId],
  )
  const report = newRows[0]
  const activeStatus = isLost ? 'Missing' : 'Looking for owner'
  if (!report) return
  const matchColumn = isLost ? 'lost_pet_id' : 'found_pet_id'
  if (report.status !== activeStatus) {
    await database.execute(`DELETE FROM pet_matches WHERE ${matchColumn} = ?`, [reportId])
    return
  }

  await database.execute(
    isLost
      ? `DELETE m FROM pet_matches m JOIN found_pets f ON f.id = m.found_pet_id
         WHERE m.lost_pet_id = ? AND f.status <> 'Looking for owner'`
      : `DELETE m FROM pet_matches m JOIN lost_pets l ON l.id = m.lost_pet_id
         WHERE m.found_pet_id = ? AND l.status <> 'Missing'`,
    [reportId],
  )

  const [candidates] = await database.execute(
    isLost
      ? "SELECT * FROM found_pets WHERE status = 'Looking for owner'"
      : "SELECT * FROM lost_pets WHERE status = 'Missing'",
  )

  for (const candidate of candidates) {
    const lost = isLost ? report : candidate
    const found = isLost ? candidate : report
    const match = scorePair(lost, found)
    if (!match || match.confidence < 45) {
      await database.execute(
        'DELETE FROM pet_matches WHERE lost_pet_id = ? AND found_pet_id = ?',
        [lost.id, found.id],
      )
      continue
    }

    const [insertResult] = await database.execute(
      'INSERT IGNORE INTO pet_matches (lost_pet_id, found_pet_id, confidence, reasons) VALUES (?, ?, ?, ?)',
      [lost.id, found.id, match.confidence, JSON.stringify(match.reasons)],
    )
    await database.execute(
      'UPDATE pet_matches SET confidence = ?, reasons = ? WHERE lost_pet_id = ? AND found_pet_id = ?',
      [match.confidence, JSON.stringify(match.reasons), lost.id, found.id],
    )
    if (!insertResult.affectedRows) continue

    const [owners] = await database.execute(
      'SELECT user_id FROM lost_pets WHERE id = ? UNION SELECT user_id FROM found_pets WHERE id = ?',
      [lost.id, found.id],
    )
    for (const owner of owners) {
      const message = `A possible match (${match.confidence}%) was found for a ${lost.pet_type.toLowerCase()}.`
      const [notification] = await database.execute(
        `INSERT INTO notifications (user_id, type, message, related_lost_pet_id, related_found_pet_id)
         SELECT ?, 'possible_match', ?, ?, ?
         WHERE NOT EXISTS (
           SELECT 1 FROM notifications
           WHERE user_id = ? AND type = 'possible_match'
             AND related_lost_pet_id = ? AND related_found_pet_id = ?
         )`,
        [owner.user_id, message, lost.id, found.id, owner.user_id, lost.id, found.id],
      )
      if (!notification.affectedRows) continue
      io.to(`user:${owner.user_id}`).emit('notification', {
        id: notification.insertId,
        type: 'possible_match',
        message,
        lostPetId: lost.id,
        foundPetId: found.id,
      })
    }
  }
}

import pool from '../config/db.js'

export function newReportMessage(petType) {
  if (petType === 'Cat') return 'A user has reported a missing cat. Help us find their beloved pet!'
  if (petType === 'Dog') return 'A dog has been reported missing in your community. Check the latest report!'
  return 'A new missing pet report has been submitted. Let’s help bring them home!'
}

export async function persistGlobalReportNotification(kind, reportId, petType, database = pool) {
  const message = newReportMessage(petType)
  const lostId = kind === 'lost' ? reportId : null
  const foundId = kind === 'found' ? reportId : null
  await database.execute(
    `INSERT INTO notifications (user_id, type, message, related_lost_pet_id, related_found_pet_id)
     SELECT id, 'new_report', ?, ?, ? FROM users`,
    [message, lostId, foundId],
  )
  return { type: 'new_report', message, lostPetId: lostId, foundPetId: foundId }
}

export function broadcastReportNotification(io, notification) {
  io.emit('notification', notification)
}

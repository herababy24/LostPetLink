import 'dotenv/config'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { Server } from 'socket.io'
import pool from './config/db.js'
import { requireAuth } from './middleware/auth.js'
import { petPhotoUpload, removePetPhoto, verifyPetPhoto } from './middleware/upload.js'
import { matchNewReport, notifyNearbyReport } from './services/matching.js'

const app = express()
const server = http.createServer(app)
const clientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const io = new Server(server, { cors: { origin: clientOrigins, methods: ['GET', 'POST'] } })
const port = Number(process.env.PORT || 4000)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const kinds = {
  lost: {
    table: 'lost_pets',
    dateField: 'date_last_seen',
    locationField: 'last_seen_location',
    descriptionField: 'description',
    statusValues: ['Missing', 'Reunited', 'Closed'],
  },
  found: {
    table: 'found_pets',
    dateField: 'date_found',
    locationField: 'location_found',
    descriptionField: 'physical_description',
    statusValues: ['Looking for owner', 'Reunited', 'Closed'],
  },
}
const petTypes = ['Dog', 'Cat', 'Other']
const genders = ['Male', 'Female', 'Unknown']

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
app.use(cors({ origin: clientOrigins }))
app.use(express.json({ limit: '1mb' }))
app.use((req, _res, next) => {
  req.body = req.body || {}
  next()
})
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  dotfiles: 'deny',
  index: false,
  maxAge: '1d',
}))

io.use((socket, next) => {
  const token = socket.handshake.auth?.token
  if (!token) return next(new Error('Authentication required'))
  try {
    socket.user = jwt.verify(token, process.env.JWT_SECRET)
    if (!socket.user?.id) return next(new Error('Invalid authentication token'))
    return next()
  } catch {
    return next(new Error('Invalid authentication token'))
  }
})
io.on('connection', (socket) => socket.join(`user:${socket.user.id}`))

const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false })
const fail = (res, status, message) => res.status(status).json({ error: message })
const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const validCoordinate = (value, min, max) => value === undefined || value === null
  || (typeof value === 'string' && value.trim() === '')
  || ((typeof value === 'string' || typeof value === 'number')
    && Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max)
const reportKind = (value) => kinds[value] || null
const requireReportKind = (req, res, next) => reportKind(req.params.kind)
  ? next()
  : fail(res, 400, 'Invalid report type.')
const reportPhoto = (value) => value ? `/uploads/${path.basename(value)}` : null
async function discardPetPhoto(photoPath) {
  try {
    await removePetPhoto(photoPath)
  } catch (error) {
    console.error('Unable to remove pet photo file:', error)
  }
}
const normalizeReport = (row, kind) => ({
  ...row,
  kind,
  petName: row.pet_name || '',
  petType: row.pet_type,
  date: row[kinds[kind].dateField],
  location: row[kinds[kind].locationField],
  description: row[kinds[kind].descriptionField] || row.distinguishing_features || row.additional_notes || '',
  photo: reportPhoto(row.photo_path),
  reporter: row.full_name,
  contactPhone: row.phone,
  contactEmail: row.email,
})

function validateReport(body, kind) {
  const textFields = kind === 'lost'
    ? ['pet_name', 'pet_type', 'breed', 'gender', 'age', 'color', 'distinguishing_features',
      'last_seen_location', 'date_last_seen', 'description']
    : ['pet_type', 'breed', 'gender', 'color', 'physical_description', 'location_found', 'date_found', 'additional_notes']
  if (textFields.some((field) => body[field] !== undefined && typeof body[field] !== 'string')) {
    return 'Report fields must be text.'
  }
  const common = ['pet_type', 'color', kinds[kind].locationField, kinds[kind].dateField]
  if (common.some((field) => !String(body[field] || '').trim())) return 'Please complete all required fields.'
  if (!petTypes.includes(body.pet_type)) return 'Choose a valid pet type.'
  if (body.gender && !genders.includes(body.gender)) return 'Choose a valid gender.'
  const date = body[kinds[kind].dateField]
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))
    || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return 'Enter a valid date.'
  if (date > new Date().toISOString().slice(0, 10)) return 'Report dates cannot be in the future.'
  const limits = kind === 'lost'
    ? { pet_name: 100, breed: 100, age: 40, color: 100, last_seen_location: 255, distinguishing_features: 10000, description: 10000 }
    : { breed: 100, color: 100, location_found: 255, physical_description: 10000, additional_notes: 10000 }
  if (Object.entries(limits).some(([field, max]) => (body[field] || '').length > max)) {
    return 'One or more report fields are too long.'
  }
  if (!validCoordinate(body.latitude, -90, 90) || !validCoordinate(body.longitude, -180, 180)) {
    return 'Choose valid map coordinates or leave both coordinates blank.'
  }
  const hasLatitude = body.latitude !== undefined && body.latitude !== null
    && !(typeof body.latitude === 'string' && !body.latitude.trim())
  const hasLongitude = body.longitude !== undefined && body.longitude !== null
    && !(typeof body.longitude === 'string' && !body.longitude.trim())
  if (hasLatitude !== hasLongitude) return 'Choose both map coordinates together.'
  if (kind === 'lost' && !String(body.pet_name || '').trim()) return 'Pet name is required for lost pet reports.'
  return null
}

function reportValues(body, kind, userId, photoPath, includeUser = true) {
  const values = []
  if (includeUser) values.push(userId)
  if (kind === 'lost') values.push(body.pet_name.trim())
  values.push(body.pet_type, body.breed?.trim() || null, body.gender || 'Unknown')
  if (kind === 'lost') values.push(body.age?.trim() || null)
  values.push(body.color.trim())
  if (kind === 'lost') values.push(body.distinguishing_features?.trim() || null)
  values.push(body[kinds[kind].locationField].trim())
  const hasCoordinates = body.latitude !== undefined && body.latitude !== null
    && body.longitude !== undefined && body.longitude !== null
    && String(body.latitude).trim() !== '' && String(body.longitude).trim() !== ''
  values.push(hasCoordinates ? Number(body.latitude) : null)
  values.push(hasCoordinates ? Number(body.longitude) : null)
  values.push(body[kinds[kind].dateField])
  if (kind === 'lost') values.push(body.description?.trim() || null)
  values.push(photoPath)
  return values
}

const lostColumns = 'user_id, pet_name, pet_type, breed, gender, age, color, distinguishing_features, last_seen_location, latitude, longitude, date_last_seen, description, photo_path'
const foundColumns = 'user_id, pet_type, breed, gender, color, physical_description, location_found, latitude, longitude, date_found, additional_notes, photo_path'
const reportColumns = { lost: lostColumns, found: foundColumns }

app.get('/api/health', async (_req, res, next) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ok', database: 'connected' })
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/register', authLimit, async (req, res, next) => {
  const { fullName, email, phone, password } = req.body
  if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 120
    || typeof email !== 'string' || email.length > 254 || !validEmail(email)
    || typeof phone !== 'string' || !phone.trim() || phone.trim().length > 30
    || typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return fail(res, 400, 'Enter your name, a valid email, phone number, and a password of at least 8 characters.')
  }
  try {
    const passwordHash = await bcrypt.hash(password, 12)
    const [result] = await pool.execute(
      'INSERT INTO users (full_name, email, phone, password_hash) VALUES (?, ?, ?, ?)',
      [fullName.trim(), email.trim().toLowerCase(), phone.trim(), passwordHash],
    )
    const user = { id: result.insertId, fullName: fullName.trim(), email: email.trim().toLowerCase(), phone: phone.trim() }
    const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '7d' })
    return res.status(201).json({ token, user })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'An account with this email already exists.')
    return next(error)
  }
})

app.post('/api/auth/login', authLimit, async (req, res, next) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = req.body.password
  if (!validEmail(email) || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
    return fail(res, 400, 'Enter a valid email and password.')
  }
  try {
    const [rows] = await pool.execute('SELECT id, full_name, email, phone, password_hash FROM users WHERE email = ?', [email])
    if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return fail(res, 401, 'The email or password is incorrect.')
    }
    const user = { id: rows[0].id, fullName: rows[0].full_name, email: rows[0].email, phone: rows[0].phone }
    const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '7d' })
    return res.json({ token, user })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/auth/me', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT id, full_name AS fullName, email, phone FROM users WHERE id = ?', [req.user.id])
    if (!rows[0]) return fail(res, 404, 'User account not found.')
    return res.json({ user: rows[0] })
  } catch (error) {
    return next(error)
  }
})

app.put('/api/auth/me', requireAuth, async (req, res, next) => {
  const { fullName, email, phone } = req.body
  if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 120
    || typeof email !== 'string' || email.length > 254 || !validEmail(email)
    || typeof phone !== 'string' || !phone.trim() || phone.trim().length > 30) {
    return fail(res, 400, 'Enter a name, valid email, and phone number.')
  }
  try {
    await pool.execute('UPDATE users SET full_name = ?, email = ?, phone = ? WHERE id = ?',
      [fullName.trim(), email.trim().toLowerCase(), phone.trim(), req.user.id])
    return res.json({ user: { id: req.user.id, fullName: fullName.trim(), email: email.trim().toLowerCase(), phone: phone.trim() } })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'An account with this email already exists.')
    return next(error)
  }
})

app.get('/api/stats', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM lost_pets) AS lostReports,
        (SELECT COUNT(*) FROM found_pets) AS foundReports,
        ((SELECT COUNT(*) FROM lost_pets WHERE status = 'Reunited') +
         (SELECT COUNT(*) FROM found_pets WHERE status = 'Reunited')) AS reunions`)
    return res.json(rows[0])
  } catch (error) {
    return next(error)
  }
})

app.get('/api/reports', async (req, res, next) => {
  try {
    const requestedKind = reportKind(req.query.kind)
    if (req.query.kind && !requestedKind) return fail(res, 400, 'Invalid report type.')
    const search = `%${String(req.query.search || '').slice(0, 100)}%`
    const type = req.query.petType || null
    const breed = `%${String(req.query.breed || '').slice(0, 100)}%`
    const color = `%${String(req.query.color || '').slice(0, 100)}%`
    const location = `%${String(req.query.location || '').slice(0, 100)}%`
    const date = req.query.date || null
    const queryFor = (kind) => {
      const table = kinds[kind].table
      const locationField = kinds[kind].locationField
      const dateField = kinds[kind].dateField
      const status = kind === 'lost' ? "status = 'Missing'" : "status = 'Looking for owner'"
      const nameFilter = kind === 'lost' ? 'OR pet_name LIKE ?' : ''
      return pool.execute(
        `SELECT p.*, u.full_name, u.phone, u.email FROM ${table} p
         JOIN users u ON u.id = p.user_id
         WHERE ${status} AND (? IS NULL OR pet_type = ?)
         AND (? = '%%' OR COALESCE(breed, '') LIKE ?)
         AND (? = '%%' OR color LIKE ?)
         AND (? = '%%' OR ${locationField} LIKE ?)
         AND (? IS NULL OR DATE(p.created_at) = ?)
         AND (? = '%%' OR COALESCE(breed, '') LIKE ? OR color LIKE ? OR ${locationField} LIKE ? ${nameFilter})
         ORDER BY p.created_at DESC LIMIT 100`,
        [type, type, breed, breed, color, color, location, location, date, date,
          search, search, search, search, ...(kind === 'lost' ? [search] : [])],
      )
    }
    const kindsToQuery = requestedKind ? [req.query.kind] : ['lost', 'found']
    const results = await Promise.all(kindsToQuery.map((kind) => queryFor(kind)))
    const reports = results.flatMap(([rows], index) => rows.map((row) => normalizeReport(row, kindsToQuery[index])))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    return res.json({ reports })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/reports/:kind/:id', async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!kind) return fail(res, 400, 'Invalid report type.')
  try {
    const [rows] = await pool.execute(
      `SELECT p.*, u.full_name, u.phone, u.email FROM ${kind.table} p JOIN users u ON u.id = p.user_id WHERE p.id = ?`,
      [req.params.id],
    )
    if (!rows[0]) return fail(res, 404, 'Report not found.')
    return res.json({ report: normalizeReport(rows[0], req.params.kind) })
  } catch (error) {
    return next(error)
  }
})

app.post('/api/reports/:kind', requireAuth, requireReportKind, petPhotoUpload.single('photo'), verifyPetPhoto, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!kind) return fail(res, 400, 'Invalid report type.')
  const validationError = validateReport(req.body, req.params.kind)
  if (validationError) {
    if (req.file) await discardPetPhoto(req.file.filename)
    return fail(res, 400, validationError)
  }
  let saved = false
  try {
    const values = reportValues(req.body, req.params.kind, req.user.id, req.file?.filename || null)
    const [result] = await pool.execute(
      `INSERT INTO ${kind.table} (${reportColumns[req.params.kind]}) VALUES (${values.map(() => '?').join(', ')})`,
      values,
    )
    saved = true
    await matchNewReport(req.params.kind, result.insertId, io)
    await notifyNearbyReport(req.params.kind, result.insertId, io)
    return res.status(201).json({ id: result.insertId })
  } catch (error) {
    if (!saved && req.file) await discardPetPhoto(req.file.filename)
    return next(error)
  }
})

app.put('/api/reports/:kind/:id', requireAuth, requireReportKind, petPhotoUpload.single('photo'), verifyPetPhoto, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!kind) return fail(res, 400, 'Invalid report type.')
  const validationError = validateReport(req.body, req.params.kind)
  if (validationError) {
    if (req.file) await discardPetPhoto(req.file.filename)
    return fail(res, 400, validationError)
  }
  let saved = false
  try {
    const [existing] = await pool.execute(`SELECT * FROM ${kind.table} WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id])
    if (!existing[0]) {
      if (req.file) await discardPetPhoto(req.file.filename)
      return fail(res, 404, 'Your report could not be found.')
    }
    const allValues = reportValues(req.body, req.params.kind, req.user.id, req.file?.filename || existing[0].photo_path, false)
    const columns = reportColumns[req.params.kind].split(', ').slice(1)
    const assignments = columns.map((column) => `${column} = ?`).join(', ')
    await pool.execute(`UPDATE ${kind.table} SET ${assignments} WHERE id = ? AND user_id = ?`,
      [...allValues, req.params.id, req.user.id])
    saved = true
    if (req.file && existing[0].photo_path) await discardPetPhoto(existing[0].photo_path)

    const [owners] = await pool.execute(
      req.params.kind === 'lost'
        ? `SELECT DISTINCT f.user_id FROM pet_matches m JOIN found_pets f ON f.id = m.found_pet_id
           WHERE m.lost_pet_id = ? AND f.user_id <> ?`
        : `SELECT DISTINCT l.user_id FROM pet_matches m JOIN lost_pets l ON l.id = m.lost_pet_id
           WHERE m.found_pet_id = ? AND l.user_id <> ?`,
      [req.params.id, req.user.id],
    )
    for (const owner of owners) {
      const message = `A ${req.body.pet_type.toLowerCase()} report was updated.`
      const lostId = req.params.kind === 'lost' ? Number(req.params.id) : null
      const foundId = req.params.kind === 'found' ? Number(req.params.id) : null
      const [notification] = await pool.execute(
        `INSERT INTO notifications (user_id, type, message, related_lost_pet_id, related_found_pet_id)
         VALUES (?, 'report_update', ?, ?, ?)`,
        [owner.user_id, message, lostId, foundId],
      )
      io.to(`user:${owner.user_id}`).emit('notification', {
        id: notification.insertId, type: 'report_update', message, lostPetId: lostId, foundPetId: foundId,
      })
    }
    await matchNewReport(req.params.kind, Number(req.params.id), io)
    return res.json({ id: Number(req.params.id) })
  } catch (error) {
    if (!saved && req.file) await discardPetPhoto(req.file.filename)
    return next(error)
  }
})

app.delete('/api/reports/:kind/:id', requireAuth, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!kind) return fail(res, 400, 'Invalid report type.')
  try {
    const [rows] = await pool.execute(`SELECT photo_path FROM ${kind.table} WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id])
    if (!rows[0]) return fail(res, 404, 'Your report could not be found.')
    const [result] = await pool.execute(`DELETE FROM ${kind.table} WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id])
    if (!result.affectedRows) return fail(res, 404, 'Your report could not be found.')
    await discardPetPhoto(rows[0].photo_path)
    return res.status(204).end()
  } catch (error) {
    return next(error)
  }
})

app.patch('/api/reports/:kind/:id/status', requireAuth, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!kind) return fail(res, 400, 'Invalid report type.')
  const { status } = req.body
  if (!kind.statusValues.includes(status)) return fail(res, 400, 'Choose a valid report status.')
  try {
    const [existing] = await pool.execute(
      `SELECT status FROM ${kind.table} WHERE id = ? AND user_id = ?`,
      [req.params.id, req.user.id],
    )
    if (!existing[0]) return fail(res, 404, 'Your report could not be found.')
    if (existing[0].status === status) return res.json({ updated: false, status })
    const [result] = await pool.execute(
      `UPDATE ${kind.table} SET status = ? WHERE id = ? AND user_id = ?`,
      [status, req.params.id, req.user.id],
    )
    if (!result.affectedRows) return fail(res, 409, 'The report changed while you were updating it. Refresh and try again.')
    const [owners] = await pool.execute(
      req.params.kind === 'lost'
        ? `SELECT DISTINCT f.user_id FROM pet_matches m JOIN found_pets f ON f.id = m.found_pet_id
           WHERE m.lost_pet_id = ? AND f.user_id <> ?`
        : `SELECT DISTINCT l.user_id FROM pet_matches m JOIN lost_pets l ON l.id = m.lost_pet_id
           WHERE m.found_pet_id = ? AND l.user_id <> ?`,
      [req.params.id, req.user.id],
    )
    for (const owner of owners) {
      const message = `A related pet report was updated to “${status}”.`
      const lostId = req.params.kind === 'lost' ? Number(req.params.id) : null
      const foundId = req.params.kind === 'found' ? Number(req.params.id) : null
      const [notification] = await pool.execute(
        `INSERT INTO notifications (user_id, type, message, related_lost_pet_id, related_found_pet_id)
         VALUES (?, 'report_update', ?, ?, ?)`,
        [owner.user_id, message, lostId, foundId],
      )
      io.to(`user:${owner.user_id}`).emit('notification', {
        id: notification.insertId, type: 'report_update', message, lostPetId: lostId, foundPetId: foundId,
      })
    }
    await matchNewReport(req.params.kind, Number(req.params.id), io)
    return res.json({ updated: true, status })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/dashboard', requireAuth, async (req, res, next) => {
  try {
    const [counts] = await pool.execute(
      `SELECT
        (SELECT COUNT(*) FROM lost_pets WHERE user_id = ?) +
        (SELECT COUNT(*) FROM found_pets WHERE user_id = ?) AS total,
        (SELECT COUNT(*) FROM lost_pets WHERE user_id = ?) AS lost,
        (SELECT COUNT(*) FROM found_pets WHERE user_id = ?) AS found`,
      [req.user.id, req.user.id, req.user.id, req.user.id],
    )
    const [lost] = await pool.execute(
      `SELECT p.*, u.full_name, u.phone, u.email FROM lost_pets p JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 30`, [req.user.id])
    const [found] = await pool.execute(
      `SELECT p.*, u.full_name, u.phone, u.email FROM found_pets p JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 30`, [req.user.id])
    const [matches] = await pool.execute(
      `SELECT m.*, l.pet_name, l.pet_type, l.photo_path AS lost_photo, l.last_seen_location,
        f.photo_path AS found_photo, f.location_found, f.id AS found_id,
        l.user_id = ? AS owns_lost, f.user_id = ? AS owns_found
       FROM pet_matches m JOIN lost_pets l ON l.id = m.lost_pet_id
       JOIN found_pets f ON f.id = m.found_pet_id
       WHERE l.user_id = ? OR f.user_id = ? ORDER BY m.confidence DESC LIMIT 20`,
      [req.user.id, req.user.id, req.user.id, req.user.id])
    const [notifications] = await pool.execute(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30', [req.user.id])
    const [unreadNotifications] = await pool.execute(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = FALSE',
      [req.user.id],
    )
    return res.json({
      counts: counts[0],
      lost: lost.map((row) => normalizeReport(row, 'lost')),
      found: found.map((row) => normalizeReport(row, 'found')),
      matches: matches.map((row) => ({
        ...row,
        lost_photo: reportPhoto(row.lost_photo),
        found_photo: reportPhoto(row.found_photo),
        reasons: typeof row.reasons === 'string' ? JSON.parse(row.reasons) : row.reasons,
      })),
      notifications,
      unreadNotificationCount: unreadNotifications[0].count,
    })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/matches', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT m.*, l.pet_name, l.pet_type, l.photo_path AS lost_photo, l.last_seen_location,
       f.photo_path AS found_photo, f.location_found, f.id AS found_id,
       l.user_id = ? AS owns_lost, f.user_id = ? AS owns_found
       FROM pet_matches m JOIN lost_pets l ON l.id = m.lost_pet_id
       JOIN found_pets f ON f.id = m.found_pet_id
       JOIN users lu ON lu.id = l.user_id JOIN users fu ON fu.id = f.user_id
       WHERE lu.id = ? OR fu.id = ? ORDER BY m.confidence DESC LIMIT 100`,
      [req.user.id, req.user.id, req.user.id, req.user.id])
    return res.json({ matches: rows.map((row) => ({
      ...row,
      lost_photo: reportPhoto(row.lost_photo),
      found_photo: reportPhoto(row.found_photo),
      reasons: typeof row.reasons === 'string' ? JSON.parse(row.reasons) : row.reasons,
    })) })
  } catch (error) {
    return next(error)
  }
})

app.patch('/api/notifications/:id/read', requireAuth, async (req, res, next) => {
  try {
    const [result] = await pool.execute(
      'UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?', [req.params.id, req.user.id])
    if (!result.affectedRows) {
      const [rows] = await pool.execute(
        'SELECT id FROM notifications WHERE id = ? AND user_id = ?', [req.params.id, req.user.id])
      if (!rows[0]) return fail(res, 404, 'Notification not found.')
    }
    return res.json({ updated: true })
  } catch (error) {
    return next(error)
  }
})

app.patch('/api/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    const [result] = await pool.execute(
      'UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE',
      [req.user.id],
    )
    return res.json({ updated: true, count: result.affectedRows })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/map', async (_req, res, next) => {
  try {
    const [lost] = await pool.execute(
      "SELECT id, pet_name, pet_type, last_seen_location AS location, latitude, longitude, 'lost' AS kind FROM lost_pets WHERE status = 'Missing' AND latitude IS NOT NULL AND longitude IS NOT NULL")
    const [found] = await pool.execute(
      "SELECT id, pet_type, location_found AS location, latitude, longitude, 'found' AS kind FROM found_pets WHERE status = 'Looking for owner' AND latitude IS NOT NULL AND longitude IS NOT NULL")
    return res.json({ reports: [...lost, ...found] })
  } catch (error) {
    return next(error)
  }
})

app.use((req, res) => fail(res, 404, `Route not found: ${req.method} ${req.path}`))
app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && 'body' in error) return fail(res, 400, 'Invalid JSON request body.')
  if (error.code === 'LIMIT_FILE_SIZE') return fail(res, 400, 'Photo must be 5 MB or smaller.')
  if (error.message?.startsWith('Photos must')) return fail(res, 400, error.message)
  if (error.code === 'ECONNREFUSED') {
    return fail(res, 503, 'LostPet Link’s database is unavailable. Start MySQL and check backend/.env.')
  }
  console.error(error)
  return fail(res, 500, 'Something went wrong while processing your request.')
})

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be set to a random secret of at least 32 characters.')
  process.exit(1)
}

server.listen(port, async () => {
  try {
    await pool.query('SELECT 1')
    console.log(`LostPet Link API listening on http://localhost:${port}`)
  } catch (error) {
    console.error('Unable to connect to MySQL. Check backend/.env and run database/database.sql.', error.message)
  }
})

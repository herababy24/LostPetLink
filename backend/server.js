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
import { createRequireAdmin } from './middleware/admin.js'
import { petPhotoUpload, removePetPhoto, verifyPetPhoto } from './middleware/upload.js'
import { matchNewReport, notifyNearbyReport } from './services/matching.js'
import { broadcastReportNotification, persistGlobalReportNotification } from './services/notifications.js'
import { reportValues } from './services/reports.js'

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
    statusValues: ['Missing', 'Found', 'Closed'],
  },
  found: {
    table: 'found_pets',
    dateField: 'date_found',
    locationField: 'location_found',
    descriptionField: 'physical_description',
    statusValues: ['Looking for owner', 'Found', 'Closed'],
  },
}
const requireAdmin = createRequireAdmin(pool)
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
    : ['pet_name', 'pet_type', 'breed', 'gender', 'color', 'physical_description', 'location_found', 'date_found', 'additional_notes']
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
    : { pet_name: 100, breed: 100, color: 100, location_found: 255, physical_description: 10000, additional_notes: 10000 }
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

const lostColumns = 'user_id, pet_name, pet_type, breed, gender, age, color, distinguishing_features, last_seen_location, latitude, longitude, date_last_seen, description, photo_path'
const foundColumns = 'user_id, pet_name, pet_type, breed, gender, color, physical_description, location_found, latitude, longitude, date_found, additional_notes, photo_path'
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
    const user = { id: result.insertId, fullName: fullName.trim(), email: email.trim().toLowerCase(), phone: phone.trim(), role: 'user' }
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
    const user = { id: rows[0].id, fullName: rows[0].full_name, email: rows[0].email, phone: rows[0].phone, role: rows[0].role }
    const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '7d' })
    return res.json({ token, user })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/auth/me', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT id, full_name AS fullName, email, phone, role FROM users WHERE id = ?', [req.user.id])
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
    const [rows] = await pool.execute('SELECT role FROM users WHERE id = ?', [req.user.id])
    if (!rows[0]) return fail(res, 404, 'User account not found.')
    return res.json({
      user: {
        id: req.user.id,
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        role: rows[0].role,
      },
    })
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
        (SELECT COUNT(*) FROM lost_pets WHERE status = 'Found') AS foundLostReports`)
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
    const queryFor = (kind, status) => {
      const table = kinds[kind].table
      const locationField = kinds[kind].locationField
      const nameFilter = 'OR pet_name LIKE ?'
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
          search, search, search, search, search],
      )
    }
    const queries = req.query.kind === 'found'
      ? [['found', "status = 'Looking for owner'"], ['lost', "status = 'Found'"]]
      : req.query.kind === 'lost'
        ? [['lost', "status = 'Missing'"]]
        : [['lost', "status = 'Missing'"], ['found', "status = 'Looking for owner'"], ['lost', "status = 'Found'"]]
    const results = await Promise.all(queries.map(([kind, status]) => queryFor(kind, status)))
    const reports = results.flatMap(([rows], index) => rows.map((row) => normalizeReport(row, queries[index][0])))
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
  let connection
  try {
    const values = reportValues(req.body, req.params.kind, req.user.id, req.file?.filename || null)
    connection = await pool.getConnection()
    await connection.beginTransaction()
    const [result] = await connection.execute(
      `INSERT INTO ${kind.table} (${reportColumns[req.params.kind]}) VALUES (${values.map(() => '?').join(', ')})`,
      values,
    )
    const notification = req.params.kind === 'lost'
      ? await persistGlobalReportNotification(req.params.kind, result.insertId, req.body.pet_type, connection)
      : null
    await connection.commit()
    saved = true
    if (notification) broadcastReportNotification(io, notification)
    await matchNewReport(req.params.kind, result.insertId, io)
    await notifyNearbyReport(req.params.kind, result.insertId, io)
    return res.status(201).json({ id: result.insertId })
  } catch (error) {
    if (connection && !saved) await connection.rollback()
    if (!saved && req.file) await discardPetPhoto(req.file.filename)
    return next(error)
  } finally {
    connection?.release()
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

app.get('/api/notifications', requireAuth, async (req, res, next) => {
  try {
    const [notifications] = await pool.execute(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.user.id],
    )
    const [counts] = await pool.execute(
      'SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = FALSE',
      [req.user.id],
    )
    return res.json({ notifications, unreadCount: counts[0].unreadCount })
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
      "SELECT id, pet_name, pet_type, last_seen_location AS location, latitude, longitude, status, 'lost' AS kind, 'lost' AS map_kind FROM lost_pets WHERE status = 'Missing' AND latitude IS NOT NULL AND longitude IS NOT NULL")
    const [foundLost] = await pool.execute(
      "SELECT id, pet_name, pet_type, last_seen_location AS location, latitude, longitude, status, 'lost' AS kind, 'found' AS map_kind FROM lost_pets WHERE status = 'Found' AND latitude IS NOT NULL AND longitude IS NOT NULL")
    const [found] = await pool.execute(
      "SELECT id, pet_name, pet_type, location_found AS location, latitude, longitude, status, 'found' AS kind, 'found' AS map_kind FROM found_pets WHERE status = 'Looking for owner' AND latitude IS NOT NULL AND longitude IS NOT NULL")
    return res.json({ reports: [...lost, ...foundLost, ...found] })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const [counts] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM lost_pets WHERE status = 'Missing') AS lost,
        (SELECT COUNT(*) FROM found_pets) AS found,
        (SELECT COUNT(*) FROM lost_pets WHERE status = 'Found') AS foundLost,
        (SELECT COUNT(*) FROM notifications) AS notifications`)
    const [lost] = await pool.query(
      `SELECT p.*, u.full_name, u.phone, u.email FROM lost_pets p JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC LIMIT 5`)
    const [found] = await pool.query(
      `SELECT p.*, u.full_name, u.phone, u.email FROM found_pets p JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC LIMIT 5`)
    const [activities] = await pool.query(
      `SELECT n.id, n.type, n.message, n.created_at, u.full_name
       FROM notifications n JOIN users u ON u.id = n.user_id
       ORDER BY n.created_at DESC LIMIT 10`)
    return res.json({
      counts: counts[0],
      latestReports: [
        ...lost.map((row) => normalizeReport(row, 'lost')),
        ...found.map((row) => normalizeReport(row, 'found')),
      ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 8),
      activities,
    })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/admin/users', requireAuth, requireAdmin, async (req, res, next) => {
  const search = `%${String(req.query.search || '').slice(0, 100)}%`
  const role = String(req.query.role || '')
  if (role && !['user', 'admin'].includes(role)) return fail(res, 400, 'Choose a valid user role.')
  try {
    const [users] = await pool.execute(
      `SELECT u.id, u.full_name AS fullName, u.email, u.phone, u.role, u.created_at,
        (SELECT COUNT(*) FROM lost_pets l WHERE l.user_id = u.id AND l.status = 'Missing') AS lostReports,
        ((SELECT COUNT(*) FROM found_pets f WHERE f.user_id = u.id) +
         (SELECT COUNT(*) FROM lost_pets l WHERE l.user_id = u.id AND l.status = 'Found')) AS foundReports
       FROM users u
       WHERE (? = '%%' OR u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)
         AND (? = '' OR u.role = ?)
       ORDER BY u.created_at DESC`,
      [search, search, search, search, role, role],
    )
    return res.json({ users })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id)) return fail(res, 400, 'Choose a valid user.')
  try {
    const [users] = await pool.execute(
      'SELECT id, full_name AS fullName, email, phone, role, created_at, updated_at FROM users WHERE id = ?',
      [req.params.id],
    )
    if (!users[0]) return fail(res, 404, 'User not found.')
    const [lost] = await pool.execute(
      `SELECT p.*, u.full_name, u.phone, u.email FROM lost_pets p JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ? ORDER BY p.created_at DESC`, [req.params.id])
    const [found] = await pool.execute(
      `SELECT p.*, u.full_name, u.phone, u.email FROM found_pets p JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ? ORDER BY p.created_at DESC`, [req.params.id])
    const [foundLost] = await pool.execute(
      `SELECT p.*, u.full_name, u.phone, u.email FROM lost_pets p JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ? AND p.status = 'Found' ORDER BY p.created_at DESC`, [req.params.id])
    return res.json({
      user: users[0],
      lost: lost.map((row) => normalizeReport(row, 'lost')),
      found: [
        ...found.map((row) => normalizeReport(row, 'found')),
        ...foundLost.map((row) => normalizeReport(row, 'lost')),
      ],
    })
  } catch (error) {
    return next(error)
  }
})

app.post('/api/admin/users', requireAuth, requireAdmin, async (req, res, next) => {
  const { fullName, email, phone, password, role = 'user' } = req.body
  if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 120
    || typeof email !== 'string' || email.length > 254 || !validEmail(email)
    || typeof phone !== 'string' || !phone.trim() || phone.trim().length > 30
    || typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72
    || !['user', 'admin'].includes(role)) {
    return fail(res, 400, 'Enter a name, valid email, phone, password of at least 8 characters, and valid role.')
  }
  try {
    const passwordHash = await bcrypt.hash(password, 12)
    const [result] = await pool.execute(
      'INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      [fullName.trim(), email.trim().toLowerCase(), phone.trim(), passwordHash, role],
    )
    return res.status(201).json({ id: result.insertId })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'An account with this email already exists.')
    return next(error)
  }
})

app.put('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id)) return fail(res, 400, 'Choose a valid user.')
  const { fullName, email, phone, role } = req.body
  if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 120
    || typeof email !== 'string' || email.length > 254 || !validEmail(email)
    || typeof phone !== 'string' || !phone.trim() || phone.trim().length > 30
    || !['user', 'admin'].includes(role)) {
    return fail(res, 400, 'Enter a name, valid email, phone, and valid role.')
  }
  if (Number(req.params.id) === Number(req.user.id) && role !== 'admin') {
    return fail(res, 400, 'You cannot remove your own administrator access.')
  }
  try {
    const [result] = await pool.execute(
      'UPDATE users SET full_name = ?, email = ?, phone = ?, role = ? WHERE id = ?',
      [fullName.trim(), email.trim().toLowerCase(), phone.trim(), role, req.params.id],
    )
    if (!result.affectedRows) {
      const [rows] = await pool.execute('SELECT id FROM users WHERE id = ?', [req.params.id])
      if (!rows[0]) return fail(res, 404, 'User not found.')
    }
    return res.json({ updated: true })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'An account with this email already exists.')
    return next(error)
  }
})

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id)) return fail(res, 400, 'Choose a valid user.')
  if (Number(req.params.id) === Number(req.user.id)) return fail(res, 400, 'You cannot delete your own account.')
  let connection
  try {
    connection = await pool.getConnection()
    await connection.beginTransaction()
    const [users] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.params.id])
    if (!users[0]) {
      await connection.rollback()
      return fail(res, 404, 'User not found.')
    }
    const [photos] = await connection.execute(
      'SELECT photo_path FROM lost_pets WHERE user_id = ? UNION ALL SELECT photo_path FROM found_pets WHERE user_id = ?',
      [req.params.id, req.params.id],
    )
    await connection.execute('DELETE FROM users WHERE id = ?', [req.params.id])
    await connection.commit()
    for (const photo of photos) await discardPetPhoto(photo.photo_path)
    return res.status(204).end()
  } catch (error) {
    if (connection) await connection.rollback()
    return next(error)
  } finally {
    connection?.release()
  }
})

app.get('/api/admin/reports/:kind', requireAuth, requireAdmin, requireReportKind, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  const search = `%${String(req.query.search || '').slice(0, 100)}%`
  const status = String(req.query.status || '')
  if (status && !kind.statusValues.includes(status)) return fail(res, 400, 'Choose a valid report status.')
  try {
    const queryFor = async (sourceKind, reportStatus) => {
      const source = kinds[sourceKind]
      const [rows] = await pool.execute(
        `SELECT p.*, u.full_name, u.phone, u.email FROM ${source.table} p JOIN users u ON u.id = p.user_id
         WHERE (? = '%%' OR p.pet_name LIKE ? OR p.pet_type LIKE ? OR p.breed LIKE ? OR p.color LIKE ?
           OR p.${source.locationField} LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)
           AND (? = '' OR p.status = ?)
         ORDER BY p.created_at DESC`,
        [search, search, search, search, search, search, search, search, reportStatus, reportStatus],
      )
      return rows.map((row) => normalizeReport(row, sourceKind))
    }
    const sourceKinds = req.params.kind === 'found'
      ? [['found', status], ...(status === '' || status === 'Found' ? [['lost', 'Found']] : [])]
      : [['lost', status]]
    const reportLists = await Promise.all(sourceKinds.map(([sourceKind, reportStatus]) => queryFor(sourceKind, reportStatus)))
    return res.json({
      reports: reportLists.flat()
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
    })
  } catch (error) {
    return next(error)
  }
})

app.post('/api/admin/reports/:kind', requireAuth, requireAdmin, requireReportKind, petPhotoUpload.single('photo'), verifyPetPhoto, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  const validationError = validateReport(req.body, req.params.kind)
  const userId = Number(req.body.user_id)
  if (validationError || !Number.isSafeInteger(userId) || userId < 1) {
    if (req.file) await discardPetPhoto(req.file.filename)
    return fail(res, 400, validationError || 'Choose a valid report owner.')
  }
  let saved = false
  try {
    const [users] = await pool.execute('SELECT id FROM users WHERE id = ?', [userId])
    if (!users[0]) {
      if (req.file) await discardPetPhoto(req.file.filename)
      return fail(res, 400, 'Choose an existing report owner.')
    }
    const values = reportValues(req.body, req.params.kind, userId, req.file?.filename || null)
    const [result] = await pool.execute(
      `INSERT INTO ${kind.table} (${reportColumns[req.params.kind]}) VALUES (${values.map(() => '?').join(', ')})`,
      values,
    )
    saved = true
    await matchNewReport(req.params.kind, result.insertId, io)
    return res.status(201).json({ id: result.insertId })
  } catch (error) {
    if (!saved && req.file) await discardPetPhoto(req.file.filename)
    return next(error)
  }
})

app.put('/api/admin/reports/:kind/:id', requireAuth, requireAdmin, requireReportKind, petPhotoUpload.single('photo'), verifyPetPhoto, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!/^[1-9]\d*$/.test(req.params.id)) {
    if (req.file) await discardPetPhoto(req.file.filename)
    return fail(res, 400, 'Choose a valid report.')
  }
  const validationError = validateReport(req.body, req.params.kind)
  const userId = Number(req.body.user_id)
  if (validationError || !Number.isSafeInteger(userId) || userId < 1) {
    if (req.file) await discardPetPhoto(req.file.filename)
    return fail(res, 400, validationError || 'Choose a valid report owner.')
  }
  let saved = false
  try {
    const [existing] = await pool.execute(`SELECT * FROM ${kind.table} WHERE id = ?`, [req.params.id])
    if (!existing[0]) {
      if (req.file) await discardPetPhoto(req.file.filename)
      return fail(res, 404, 'Report not found.')
    }
    const [users] = await pool.execute('SELECT id FROM users WHERE id = ?', [userId])
    if (!users[0]) {
      if (req.file) await discardPetPhoto(req.file.filename)
      return fail(res, 400, 'Choose an existing report owner.')
    }
    const values = reportValues(req.body, req.params.kind, userId, req.file?.filename || existing[0].photo_path)
    const columns = reportColumns[req.params.kind].split(', ')
    const assignments = columns.map((column) => `${column} = ?`).join(', ')
    await pool.execute(`UPDATE ${kind.table} SET ${assignments} WHERE id = ?`, [...values, req.params.id])
    saved = true
    if (req.file && existing[0].photo_path) await discardPetPhoto(existing[0].photo_path)
    await matchNewReport(req.params.kind, Number(req.params.id), io)
    return res.json({ id: Number(req.params.id) })
  } catch (error) {
    if (!saved && req.file) await discardPetPhoto(req.file.filename)
    return next(error)
  }
})

app.patch('/api/admin/reports/:kind/:id/status', requireAuth, requireAdmin, requireReportKind, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!/^[1-9]\d*$/.test(req.params.id)) return fail(res, 400, 'Choose a valid report.')
  if (!kind.statusValues.includes(req.body.status)) return fail(res, 400, 'Choose a valid report status.')
  try {
    const [result] = await pool.execute(
      `UPDATE ${kind.table} SET status = ? WHERE id = ?`,
      [req.body.status, req.params.id],
    )
    if (!result.affectedRows) {
      const [rows] = await pool.execute(`SELECT id FROM ${kind.table} WHERE id = ?`, [req.params.id])
      if (!rows[0]) return fail(res, 404, 'Report not found.')
    }
    await matchNewReport(req.params.kind, Number(req.params.id), io)
    return res.json({ updated: true, status: req.body.status })
  } catch (error) {
    return next(error)
  }
})

app.delete('/api/admin/reports/:kind/:id', requireAuth, requireAdmin, requireReportKind, async (req, res, next) => {
  const kind = reportKind(req.params.kind)
  if (!/^[1-9]\d*$/.test(req.params.id)) return fail(res, 400, 'Choose a valid report.')
  try {
    const [rows] = await pool.execute(`SELECT photo_path FROM ${kind.table} WHERE id = ?`, [req.params.id])
    if (!rows[0]) return fail(res, 404, 'Report not found.')
    await pool.execute(`DELETE FROM ${kind.table} WHERE id = ?`, [req.params.id])
    await discardPetPhoto(rows[0].photo_path)
    return res.status(204).end()
  } catch (error) {
    return next(error)
  }
})

app.get('/api/admin/notifications', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const [notifications] = await pool.query(
      `SELECT n.*, u.full_name AS recipient_name, u.email AS recipient_email
       FROM notifications n JOIN users u ON u.id = n.user_id
       ORDER BY n.created_at DESC`)
    return res.json({ notifications })
  } catch (error) {
    return next(error)
  }
})

app.post('/api/admin/notifications/announcements', requireAuth, requireAdmin, async (req, res, next) => {
  const message = typeof req.body.message === 'string' ? req.body.message.trim() : ''
  if (!message || message.length > 500) return fail(res, 400, 'Announcement must contain 1 to 500 characters.')
  try {
    const [result] = await pool.execute(
      `INSERT INTO notifications (user_id, type, message)
       SELECT id, 'announcement', ? FROM users`,
      [message],
    )
    io.emit('notification', { type: 'announcement', message })
    return res.status(201).json({ sent: result.affectedRows })
  } catch (error) {
    return next(error)
  }
})

app.delete('/api/admin/notifications/:id', requireAuth, requireAdmin, async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id)) return fail(res, 400, 'Choose a valid notification.')
  try {
    const [result] = await pool.execute('DELETE FROM notifications WHERE id = ?', [req.params.id])
    if (!result.affectedRows) return fail(res, 404, 'Notification not found.')
    return res.status(204).end()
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

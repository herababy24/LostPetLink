export function createRequireAdmin(database) {
  return async function requireAdmin(req, res, next) {
    try {
      const [rows] = await database.execute('SELECT role FROM users WHERE id = ?', [req.user.id])
      if (!rows[0]) return res.status(401).json({ error: 'Your account could not be found.' })
      if (rows[0].role !== 'admin') return res.status(403).json({ error: 'Administrator access is required.' })
      return next()
    } catch (error) {
      return next(error)
    }
  }
}

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { open, unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import multer from 'multer'

const uploadDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads')
fs.mkdirSync(uploadDirectory, { recursive: true })

const allowedTypes = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
])

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => {
    const extension = allowedTypes.get(file.mimetype)
    callback(null, `${crypto.randomBytes(16).toString('hex')}${extension}`)
  },
})

export const petPhotoUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) {
      return callback(new Error('Photos must be JPEG, PNG, or WebP files.'))
    }
    return callback(null, true)
  },
})

export async function removePetPhoto(photoPath) {
  if (!photoPath) return
  const filename = path.basename(photoPath)
  if (filename !== photoPath) throw new Error('Invalid stored pet photo path.')
  try {
    await unlink(path.join(uploadDirectory, filename))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

export async function verifyPetPhoto(req, res, next) {
  if (!req.file) return next()
  let handle
  let header
  try {
    handle = await open(req.file.path, 'r')
    header = Buffer.alloc(12)
    const { bytesRead } = await handle.read(header, 0, header.length, 0)
    header = header.subarray(0, bytesRead)
  } catch (error) {
    return next(error)
  } finally {
    await handle?.close()
  }

  const isJpeg = header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
  const isPng = header.length >= 8 && header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const isWebp = header.length >= 12 && header.toString('ascii', 0, 4) === 'RIFF'
    && header.toString('ascii', 8, 12) === 'WEBP'
  if (isJpeg || isPng || isWebp) return next()

  await unlink(req.file.path)
  req.file = undefined
  return res.status(400).json({ error: 'The uploaded file is not a valid JPEG, PNG, or WebP image.' })
}

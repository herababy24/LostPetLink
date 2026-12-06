export function hasValidCoordinatePair(latitude, longitude) {
  const validNumber = (value) => typeof value === 'number'
    || (typeof value === 'string' && value.trim() !== '')
  if (!validNumber(latitude) || !validNumber(longitude)) return false

  const lat = Number(latitude)
  const lon = Number(longitude)
  return Number.isFinite(lat) && lat >= -90 && lat <= 90
    && Number.isFinite(lon) && lon >= -180 && lon <= 180
}

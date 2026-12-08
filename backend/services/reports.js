export function reportValues(body, kind, userId, photoPath, includeUser = true) {
  const values = []
  if (includeUser) values.push(userId)
  if (kind === 'lost' || kind === 'found') values.push(body.pet_name?.trim() || null)
  values.push(body.pet_type, body.breed?.trim() || null, body.gender || 'Unknown')
  if (kind === 'lost') values.push(body.age?.trim() || null)
  values.push(body.color.trim())
  if (kind === 'lost') values.push(body.distinguishing_features?.trim() || null)
  else values.push(body.physical_description?.trim() || null)
  values.push(body[kind === 'lost' ? 'last_seen_location' : 'location_found'].trim())
  const hasCoordinates = body.latitude !== undefined && body.latitude !== null
    && body.longitude !== undefined && body.longitude !== null
    && String(body.latitude).trim() !== '' && String(body.longitude).trim() !== ''
  values.push(hasCoordinates ? Number(body.latitude) : null)
  values.push(hasCoordinates ? Number(body.longitude) : null)
  values.push(body[kind === 'lost' ? 'date_last_seen' : 'date_found'])
  if (kind === 'lost') values.push(body.description?.trim() || null)
  else values.push(body.additional_notes?.trim() || null)
  values.push(photoPath)
  return values
}

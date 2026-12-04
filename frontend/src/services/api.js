const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

export async function api(path, options = {}) {
  const token = localStorage.getItem('lostpet-token')
  const headers = new Headers(options.headers || {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')

  let response
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers })
  } catch {
    throw new Error('Can’t reach LostPet Link right now. Check that the backend is running and try again.')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    const error = new Error(body.error || 'The request could not be completed.')
    error.status = response.status
    throw error
  }
  return response.status === 204 ? null : response.json()
}

export const socketUrl = import.meta.env.VITE_SOCKET_URL || API_URL.replace(/\/api\/?$/, '')
export const photoUrl = (path) => path ? `${socketUrl}${path}` : ''

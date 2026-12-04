import { useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { api, socketUrl } from '../services/api'
import { AuthContext } from './authContextValue'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('lostpet-token')))
  const [authError, setAuthError] = useState('')
  const [socket, setSocket] = useState(null)
  const socketRef = useRef(null)

  useEffect(() => {
    const token = localStorage.getItem('lostpet-token')
    if (!token) return
    api('/auth/me')
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch((error) => {
        if (error.status === 401) {
          localStorage.removeItem('lostpet-token')
          return
        }
        setAuthError(error.message)
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const token = localStorage.getItem('lostpet-token')
    if (!user || !token) {
      socketRef.current?.disconnect()
      socketRef.current = null
      return
    }
    const connection = io(socketUrl, { auth: { token }, transports: ['websocket', 'polling'] })
    socketRef.current = connection
    connection.on('connect', () => setSocket(connection))
    connection.on('disconnect', () => setSocket(null))
    return () => {
      connection.disconnect()
      socketRef.current = null
    }
  }, [user])

  const signIn = (session) => {
    localStorage.setItem('lostpet-token', session.token)
    setAuthError('')
    setUser(session.user)
  }
  const signOut = () => {
    localStorage.removeItem('lostpet-token')
    setAuthError('')
    setUser(null)
  }
  const value = useMemo(() => ({ user, loading, socket, authError, signIn, signOut, setUser }), [user, loading, socket, authError])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

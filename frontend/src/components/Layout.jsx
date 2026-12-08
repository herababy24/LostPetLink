import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Bell, Heart, LogOut, Menu, PawPrint, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { api } from '../services/api'

export function Brand({ light = false }) {
  return <Link to="/" className={`brand ${light ? 'brand-light' : ''}`} aria-label="LostPet Link home">
    <span className="brand-mark"><PawPrint size={21} strokeWidth={2.5} /></span>
    <span>LostPet <span className="brand-accent">Link</span></span>
  </Link>
}

export function Header() {
  const { user, signOut, socket } = useAuth()
  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationError, setNotificationError] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  useEffect(() => {
    if (!user) {
      return undefined
    }
    let active = true
    const refresh = () => api('/notifications')
      .then(({ unreadCount: count }) => {
        if (active) { setUnreadCount(Number(count) || 0); setNotificationError('') }
      })
      .catch((error) => { if (active) setNotificationError(error.message) })
    refresh()
    const onNotification = () => refresh()
    const onRead = () => refresh()
    socket?.on('notification', onNotification)
    window.addEventListener('lostpet:notifications-read', onRead)
    return () => {
      active = false
      socket?.off('notification', onNotification)
      window.removeEventListener('lostpet:notifications-read', onRead)
    }
  }, [user, socket, location.pathname])
  const logout = () => {
    signOut()
    setOpen(false)
    navigate('/')
  }
  return (
    <header className="site-header">
      <div className="header-inner">
        <Brand />
        <button type="button" className="mobile-menu" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open} aria-controls="primary-navigation">
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav id="primary-navigation" className={`main-nav ${open ? 'nav-open' : ''}`}>
          <NavLink to="/" end onClick={() => setOpen(false)}>Home</NavLink>
          <NavLink to="/browse" onClick={() => setOpen(false)}>Lost &amp; Found</NavLink>
          <NavLink to="/about" onClick={() => setOpen(false)}>About</NavLink>
          {user ? (
            <div className="nav-actions">
              <Link to="/dashboard" className="nav-icon-link" aria-label={`Dashboard, ${unreadCount} unread notifications`}><Bell size={18} /><span>Dashboard</span>{unreadCount > 0 && <span className="header-notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}</Link>
              {user.role === 'admin' && <Link to="/admin" className="login-link">Admin</Link>}
              <Link to="/profile" className="login-link">Profile</Link>
              <button type="button" className="button button-outline button-small" onClick={logout}><LogOut size={15} /> Log out</button>
              {notificationError && <span className="notification-error" role="status">{notificationError}</span>}
            </div>
          ) : (
            <div className="nav-actions">
              <Link to="/login" className="login-link">Log In</Link>
              <Link to="/register" className="button button-primary button-small">Get Started <Heart size={15} /></Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-about"><Brand light /><p>Bringing lost pets and the people who love them back together.</p></div>
        <div className="footer-links"><strong>Explore</strong><Link to="/browse">Lost &amp; found pets</Link><a href="/#how-it-works">How it works</a><Link to="/about">About us</Link></div>
        <div className="footer-links"><strong>Get involved</strong><Link to="/report/lost">Report a missing pet</Link><Link to="/report/found">Report a found pet</Link><a href="mailto:hello@lostpetlink.org">Contact us</a></div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} LostPet Link</span><span>Made with care for every pet finding their way home <PawPrint size={14} /></span></div>
    </footer>
  )
}

export function PageShell({ children }) {
  return <><Header /><main>{children}</main><Footer /></>
}

export function Protected({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="page-loading">Checking your account…</div>
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return children
}

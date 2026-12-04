import { useState } from 'react'
import { Link, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Bell, Heart, LogOut, Menu, PawPrint, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'

export function Brand({ light = false }) {
  return <Link to="/" className={`brand ${light ? 'brand-light' : ''}`} aria-label="LostPet Link home">
    <span className="brand-mark"><PawPrint size={21} strokeWidth={2.5} /></span>
    <span>lostpet<span className="brand-accent">link</span></span>
  </Link>
}

export function Header() {
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const logout = () => {
    signOut()
    setOpen(false)
    navigate('/')
  }
  return (
    <header className="site-header">
      <div className="header-inner">
        <Brand />
        <button className="mobile-menu" onClick={() => setOpen(!open)} aria-label="Toggle navigation">
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav className={`main-nav ${open ? 'nav-open' : ''}`}>
          <NavLink to="/" onClick={() => setOpen(false)}>Home</NavLink>
          <a href="/#about" onClick={() => setOpen(false)}>About us</a>
          <NavLink to="/browse" onClick={() => setOpen(false)}>Lost &amp; Found</NavLink>
          <a href="/#how-it-works" onClick={() => setOpen(false)}>How it works</a>
          {user ? (
            <div className="nav-actions">
              <Link to="/dashboard" className="nav-icon-link" aria-label="Dashboard"><Bell size={18} /><span>Dashboard</span></Link>
              <Link to="/profile" className="login-link">Profile</Link>
              <button className="button button-outline button-small" onClick={logout}><LogOut size={15} /> Log out</button>
            </div>
          ) : (
            <div className="nav-actions">
              <Link to="/login" className="login-link">Log in</Link>
              <Link to="/register" className="button button-primary button-small">Get started <Heart size={15} /></Link>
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
        <div className="footer-links"><strong>Explore</strong><Link to="/browse">Lost &amp; found pets</Link><a href="/#how-it-works">How it works</a><a href="/#about">About us</a></div>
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

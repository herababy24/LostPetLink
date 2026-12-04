import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Bell, CalendarDays, Check, CheckCircle2,
  ChevronDown, CircleHelp, HeartHandshake, MapPin, PawPrint,
  Plus, Search, ShieldCheck, SlidersHorizontal, Sparkles, Upload, UserRound, X,
} from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { api, photoUrl } from '../services/api'

const MapPanel = lazy(() => import('../components/MapPanel'))
const MapLoading = ({ height }) => <div className="map-wrap map-loading" style={{ height }}>Loading map…</div>

const today = () => {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 10)
}
const showDate = (date) => date ? new Date(`${String(date).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, {
  month: 'short', day: 'numeric', year: 'numeric',
}) : 'Date not listed'
const errorText = (error) => error?.message || 'Something went wrong. Please try again.'

function Notice({ children, tone = 'error', onClose }) {
  if (!children) return null
  return <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    {tone === 'error' ? <CircleHelp size={18} /> : <CheckCircle2 size={18} />}
    <span>{children}</span>{onClose && <button onClick={onClose} aria-label="Dismiss"><X size={16} /></button>}
  </div>
}

function SectionHeading({ eyebrow, title, copy, link, to = '/browse' }) {
  return <div className="section-heading">
    <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2>{copy && <p>{copy}</p>}</div>
    {link && <Link className="text-link" to={to}>{link} <ArrowRight size={17} /></Link>}
  </div>
}

export function ReportCard({ report, compact = false }) {
  const isLost = report.kind === 'lost'
  return <article className={`report-card ${compact ? 'report-card-compact' : ''}`}>
    <Link className="report-image" to={`/pet/${report.kind}/${report.id}`}>
      {report.photo
        ? <img src={photoUrl(report.photo)} alt={report.petName ? `${report.petName}, ${report.petType}` : `${report.petType} report`} loading="lazy" />
        : <div className="photo-placeholder"><PawPrint size={38} /><span>Photo not available</span></div>}
      <span className={`status-pill ${isLost ? 'status-lost' : 'status-found'}`}>{isLost ? 'Missing' : 'Found'}</span>
    </Link>
    <div className="report-content">
      <div className="report-title-line">
        <h3>{report.petName || `${report.petType} looking for a home`}</h3>
        <span className="report-date">{showDate(report.date)}</span>
      </div>
      <p className="report-meta">{report.breed || report.petType}{report.gender && report.gender !== 'Unknown' ? ` · ${report.gender}` : ''}</p>
      <p className="report-location"><MapPin size={15} />{report.location || 'Location not listed'}</p>
      {!compact && report.description && <p className="report-description">{report.description}</p>}
      <Link to={`/pet/${report.kind}/${report.id}`} className="text-link">View details <ArrowRight size={15} /></Link>
    </div>
  </article>
}

function EmptyState({ title, copy, action, to }) {
  return <div className="empty-state"><span className="empty-icon"><PawPrint size={24} /></span><h3>{title}</h3><p>{copy}</p>
    {action && <Link className="button button-primary" to={to}>{action}</Link>}</div>
}

export function HomePage() {
  const [stats, setStats] = useState(null)
  const [reports, setReports] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    Promise.all([api('/stats'), api('/reports')])
      .then(([statsData, reportData]) => { setStats(statsData); setReports(reportData.reports.slice(0, 3)) })
      .catch((cause) => setError(errorText(cause)))
  }, [])
  return <>
    <section className="hero-section">
      <div className="hero-inner">
        <div className="hero-copy">
          <span className="hero-label"><HeartHandshake size={16} /> Together, they find their way home</span>
          <h1>Helping lost pets<br />find their <em>way home.</em></h1>
          <p>Every minute matters when a pet goes missing. Let’s bring your community together to get them home safe.</p>
          <div className="hero-actions">
            <Link to="/browse?kind=lost" className="button button-primary button-large">Find a missing pet <ArrowRight size={18} /></Link>
            <Link to="/report/lost" className="button button-soft button-large"><Plus size={18} /> Report a pet</Link>
          </div>
          <div className="hero-trust"><div className="trust-avatars"><span>🐕</span><span>🐈</span><span>🐾</span></div><span><strong>Every report makes a difference.</strong><br />Join a caring community near you.</span></div>
        </div>
        <div className="hero-visual">
          <div className="hero-image-frame">
            <img src="https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=960&q=85" alt="Golden retriever looking at the camera" />
            <div className="hero-note"><span className="note-icon"><PawPrint size={18} /></span><span><strong>Hope is closer</strong><small>One community. One happy reunion.</small></span><HeartHandshake className="note-heart" size={21} /></div>
          </div>
          <span className="hero-sparkle sparkle-one">✳</span><span className="hero-sparkle sparkle-two">✦</span>
          <div className="hero-sticker"><PawPrint size={19} /><span>Lost? Found?<br /><strong>We’re here.</strong></span></div>
        </div>
      </div>
      <div className="hero-wave"></div>
    </section>

    <section className="stats-strip">
      <div className="stats-inner">
        <div className="stat-intro"><span className="eyebrow">Small acts, big reunions</span><strong>Our community<br />is making a difference.</strong></div>
        <div className="stat-item"><span className="stat-number">{stats?.lostReports ?? '—'}</span><span>missing pets reported</span></div>
        <div className="stat-item"><span className="stat-number">{stats?.foundReports ?? '—'}</span><span>pets waiting to be found</span></div>
        <div className="stat-item"><span className="stat-number">{stats?.reunions ?? '—'}</span><span>happy reunions</span></div>
      </div>
    </section>

    <section className="section recent-section">
      <SectionHeading eyebrow="Community reports" title="Pets who need a helping paw" copy="A familiar face could be closer than you think." link="See all reports" />
      {error && <Notice>{error}</Notice>}
      {reports.length ? <div className="report-grid">{reports.map((report) => <ReportCard key={`${report.kind}-${report.id}`} report={report} />)}</div>
        : !error && <EmptyState title="No reports just yet" copy="When a neighbor reports a missing or found pet, their story will show up here." action="Browse reports" to="/browse" />}
      <div className="community-callout"><span className="callout-paw"><PawPrint size={24} /></span><div><h3>Seen a pet on their own?</h3><p>Your quick report might be the missing piece of someone’s story.</p></div><Link className="button button-primary" to="/report/found">Report a found pet <ArrowRight size={16} /></Link></div>
    </section>

    <section className="how-section" id="how-it-works">
      <div className="section how-inner">
        <div className="how-heading"><span className="eyebrow">Simple steps. Real impact.</span><h2>It takes a community<br />to bring them home.</h2><p>Whether you’re searching for your best friend or helping one find their people, we make it easy to take the next step.</p><Link className="text-link" to="/browse">Explore the community <ArrowRight size={16} /></Link></div>
        <div className="steps-grid">
          <div className="step-card"><span className="step-number">01</span><span className="step-icon"><Plus size={22} /></span><h3>Share the details</h3><p>Post a photo, where they were last seen, and the details that make them one of a kind.</p></div>
          <div className="step-card"><span className="step-number">02</span><span className="step-icon"><Search size={22} /></span><h3>Search together</h3><p>Neighbors browse reports and our matching system highlights similar lost and found pets.</p></div>
          <div className="step-card"><span className="step-number">03</span><span className="step-icon"><HeartHandshake size={22} /></span><h3>Make the connection</h3><p>Reach out directly, share an update, and help a pet find their way back to their people.</p></div>
        </div>
      </div>
    </section>

    <section className="section about-section" id="about">
      <div className="about-illustration"><span className="about-blob"></span><span className="about-paw"><PawPrint size={88} /></span><span className="about-heart"><HeartHandshake size={26} /></span></div>
      <div className="about-copy"><span className="eyebrow">A little hope goes a long way</span><h2>Because every pet<br />deserves to come home.</h2><p>LostPet Link is a caring neighborhood network built for those moments when a beloved pet goes missing—or a kind stranger finds one. We bring helpful information, local people, and a little hope together in one place.</p><Link to="/register" className="button button-primary">Be part of the good <ArrowRight size={16} /></Link></div>
    </section>
  </>
}

export function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [filters, setFilters] = useState({
    kind: searchParams.get('kind') || '',
    petType: '',
    breed: '',
    color: '',
    location: '',
    date: '',
    search: '',
  })
  const [reports, setReports] = useState([])
  const [markers, setMarkers] = useState([])
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const key = JSON.stringify(filters)
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
    let active = true
    api(`/reports?${query}`)
      .then(({ reports: results }) => {
        if (active) { setReports(results); setError(''); setLoadedKey(key) }
      })
      .catch((cause) => {
        if (active) { setError(errorText(cause)); setLoadedKey(key) }
      })
    return () => { active = false }
  }, [filters])
  useEffect(() => {
    api('/map').then(({ reports: items }) => setMarkers(items)).catch(() => setMarkers([]))
  }, [])
  const busy = loadedKey !== JSON.stringify(filters)
  const setFilter = (key, value) => {
    setFilters((current) => current[key] === value ? current : ({ ...current, [key]: value }))
    if (key === 'kind') {
      const next = new URLSearchParams(searchParams)
      if (value) next.set('kind', value)
      else next.delete('kind')
      setSearchParams(next, { replace: true })
    }
  }
  return <section className="page-section browse-page">
    <div className="page-intro"><span className="eyebrow">The neighborhood board</span><h1>Lost &amp; found pets</h1><p>Search local reports and help connect a pet with the people who miss them.</p></div>
    <div className="browse-layout">
      <aside className="filter-panel">
        <div className="filter-title"><SlidersHorizontal size={17} /><strong>Find a report</strong></div>
        <label className="field-label">I’m looking for
          <select value={filters.kind} onChange={(event) => setFilter('kind', event.target.value)}>
            <option value="">All reports</option><option value="lost">Missing pets</option><option value="found">Found pets</option>
          </select>
        </label>
        <label className="field-label">Pet type
          <select value={filters.petType} onChange={(event) => setFilter('petType', event.target.value)}>
            <option value="">Any type</option><option>Dog</option><option>Cat</option><option>Other</option>
          </select>
        </label>
        <label className="field-label">Breed<input value={filters.breed} onChange={(event) => setFilter('breed', event.target.value)} placeholder="e.g. tabby, beagle" /></label>
        <label className="field-label">Color<input value={filters.color} onChange={(event) => setFilter('color', event.target.value)} placeholder="e.g. black, calico" /></label>
        <label className="field-label">Location<input value={filters.location} onChange={(event) => setFilter('location', event.target.value)} placeholder="City, neighborhood" /></label>
        <label className="field-label">Date reported<input type="date" value={filters.date} onChange={(event) => setFilter('date', event.target.value)} /></label>
        <button className="button button-outline filter-reset" onClick={() => setFilters({ kind: '', petType: '', breed: '', color: '', location: '', date: '', search: '' })}>Clear filters</button>
      </aside>
      <div className="browse-results">
        <div className="browse-search"><Search size={19} /><input value={filters.search} onChange={(event) => setFilter('search', event.target.value)} placeholder="Search by pet, breed, or location" /><span>{reports.length} reports</span></div>
        <div className="map-preview"><div className="map-heading"><span><MapPin size={17} /> Reports on the map</span><Link to="/map">Open full map <ArrowRight size={15} /></Link></div><Suspense fallback={<MapLoading height={250} />}><MapPanel reports={markers} height={250} /></Suspense></div>
        {error && <Notice>{error}</Notice>}
        {busy ? <div className="page-loading">Finding reports…</div>
          : reports.length ? <div className="report-grid">{reports.map((report) => <ReportCard key={`${report.kind}-${report.id}`} report={report} />)}</div>
            : !error && <EmptyState title="No reports match those filters" copy="Try a nearby area or remove one of your filters. Every search helps." action="Report a pet" to="/report/lost" />}
      </div>
    </div>
  </section>
}

export function MapPage() {
  const [reports, setReports] = useState([])
  const [error, setError] = useState('')
  useEffect(() => { api('/map').then(({ reports: items }) => setReports(items)).catch((cause) => setError(errorText(cause))) }, [])
  return <section className="page-section map-page"><div className="page-intro"><span className="eyebrow">A little closer to home</span><h1>Pet reports near you</h1><p>Map markers appear only for reports where someone selected a location on the map.</p></div>
    {error && <Notice>{error}</Notice>}
    <Suspense fallback={<MapLoading height={560} />}><MapPanel reports={reports} height={560} /></Suspense>
    <div className="map-legend"><span><i className="legend-dot dot-lost"></i> Missing pet</span><span><i className="legend-dot dot-found"></i> Found pet</span><small>{reports.length} reports with selected map locations</small></div>
    {!reports.length && !error && <EmptyState title="No map locations shared yet" copy="Pet reports will appear here when someone chooses a location on the map." action="Browse all reports" to="/browse" />}
  </section>
}

export function AuthPage({ mode }) {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [values, setValues] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '' })
  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))
  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (mode === 'register' && values.password !== values.confirm) return setError('Your passwords don’t match.')
    setBusy(true)
    try {
      const session = await api(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(values) })
      signIn(session)
      navigate(location.state?.from?.pathname || '/dashboard', { replace: true })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  return <section className="auth-page">
    <div className="auth-aside"><div className="auth-aside-copy"><span className="eyebrow">A community that cares</span><h1>{mode === 'login' ? 'Good to have you back.' : 'Let’s bring them home.'}</h1><p>{mode === 'login' ? 'Your next step could help a pet find their way back.' : 'Join neighbors who are looking out for every little paw.'}</p><div className="auth-aside-note"><PawPrint size={24} /><span>Small acts of kindness<br /><strong>make big reunions.</strong></span></div></div><img src="https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=800&q=80" alt="A happy dog looking out" /></div>
    <div className="auth-form-side"><form className="auth-form" onSubmit={submit}>
      <span className="eyebrow">{mode === 'login' ? 'Welcome back' : 'You’re in good company'}</span>
      <h2>{mode === 'login' ? 'Sign in to your account' : 'Create your free account'}</h2>
      <p className="form-subtitle">{mode === 'login' ? 'Pick up where you left off.' : 'Together, we can make sure no pet is left behind.'}</p>
      {error && <Notice>{error}</Notice>}
      {mode === 'register' && <>
        <label className="field-label">Full name<input required autoComplete="name" value={values.fullName} onChange={update('fullName')} placeholder="Your name" /></label>
        <label className="field-label">Phone number<input required autoComplete="tel" value={values.phone} onChange={update('phone')} placeholder="Your phone number" /></label>
      </>}
      <label className="field-label">Email address<input required type="email" autoComplete="email" value={values.email} onChange={update('email')} placeholder="you@example.com" /></label>
      <label className="field-label">Password<input required type="password" minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={values.password} onChange={update('password')} placeholder="At least 8 characters" /></label>
      {mode === 'register' && <label className="field-label">Confirm password<input required type="password" minLength={8} autoComplete="new-password" value={values.confirm} onChange={update('confirm')} placeholder="Type your password again" /></label>}
      <button className="button button-primary button-full" disabled={busy}>{busy ? 'Just a moment…' : mode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={17} /></button>
      <p className="auth-switch">{mode === 'login' ? 'New to LostPet Link?' : 'Already have an account?'} <Link to={mode === 'login' ? '/register' : '/login'}>{mode === 'login' ? 'Create an account' : 'Sign in'}</Link></p>
      <div className="secure-note"><ShieldCheck size={15} /> Your contact information is shared only on your pet reports.</div>
    </form></div>
  </section>
}

const initialReport = () => ({
  pet_name: '', pet_type: 'Dog', breed: '', gender: 'Unknown', age: '', color: '',
  distinguishing_features: '', last_seen_location: '', date_last_seen: today(),
  description: '', location_found: '', date_found: today(), physical_description: '',
  additional_notes: '', latitude: '', longitude: '',
})

export function ReportFormPage() {
  const { kind: routeKind, id } = useParams()
  const kind = routeKind === 'found' ? 'found' : 'lost'
  return <ReportEditor key={`${kind}-${id || 'new'}`} kind={kind} id={id} />
}

function ReportEditor({ kind, id }) {
  const edit = Boolean(id)
  const navigate = useNavigate()
  const { user } = useAuth()
  const [values, setValues] = useState(() => initialReport())
  const [file, setFile] = useState(null)
  const [currentPhoto, setCurrentPhoto] = useState('')
  const [loading, setLoading] = useState(edit)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)

  useEffect(() => {
    if (!edit) return
    api(`/reports/${kind}/${id}`)
      .then(({ report }) => {
        setCurrentPhoto(report.photo)
        setSelected(report.latitude != null && report.longitude != null ? { latitude: report.latitude, longitude: report.longitude } : null)
        setValues({
          ...initialReport(),
          pet_name: report.pet_name || '',
          pet_type: report.pet_type,
          breed: report.breed || '',
          gender: report.gender || 'Unknown',
          age: report.age || '',
          color: report.color,
          distinguishing_features: report.distinguishing_features || '',
          last_seen_location: report.last_seen_location || '',
          date_last_seen: String(report.date_last_seen || '').slice(0, 10),
          description: report.description || '',
          location_found: report.location_found || '',
          date_found: String(report.date_found || '').slice(0, 10),
          physical_description: report.physical_description || '',
          additional_notes: report.additional_notes || '',
          latitude: report.latitude || '',
          longitude: report.longitude || '',
        })
      })
      .catch((cause) => setError(errorText(cause)))
      .finally(() => setLoading(false))
  }, [edit, id, kind])

  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))
  const locationKey = kind === 'lost' ? 'last_seen_location' : 'location_found'
  const dateKey = kind === 'lost' ? 'date_last_seen' : 'date_found'
  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    const formData = new FormData()
    for (const [key, value] of Object.entries(values)) formData.append(key, value)
    if (file) formData.append('photo', file)
    try {
      await api(`/reports/${kind}${edit ? `/${id}` : ''}`, { method: edit ? 'PUT' : 'POST', body: formData })
      navigate('/dashboard', { state: { message: edit ? 'Your report has been updated.' : 'Your pet report is live.' } })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="page-loading">Loading your report…</div>
  return <section className="page-section report-form-page">
    <Link className="back-link" to={edit ? '/dashboard' : '/browse'}><ArrowLeft size={16} /> Back</Link>
    <div className="page-intro"><span className="eyebrow">{edit ? 'Update your report' : 'Every detail can help'}</span><h1>{edit ? 'Edit pet report' : kind === 'lost' ? 'Report a missing pet' : 'Report a found pet'}</h1><p>{kind === 'lost' ? 'Share what you know so neighbors can keep an eye out.' : 'A few details can help this pet get back to the people who love them.'}</p></div>
    <form className="report-form panel" onSubmit={submit}>
      {error && <Notice>{error}</Notice>}
      {kind === 'lost' && <label className="field-label">Pet’s name *<input required maxLength={100} value={values.pet_name} onChange={update('pet_name')} placeholder="What do they answer to?" /></label>}
      <div className="form-row">
        <label className="field-label">Pet type *<select value={values.pet_type} onChange={update('pet_type')}><option>Dog</option><option>Cat</option><option>Other</option></select></label>
        <label className="field-label">Breed<input maxLength={100} value={values.breed} onChange={update('breed')} placeholder="If you know it" /></label>
      </div>
      <div className="form-row">
        <label className="field-label">Color *<input required maxLength={100} value={values.color} onChange={update('color')} placeholder="Coat color and markings" /></label>
        <label className="field-label">Gender<select value={values.gender} onChange={update('gender')}><option>Unknown</option><option>Male</option><option>Female</option></select></label>
      </div>
      {kind === 'lost' && <label className="field-label">Age<input maxLength={40} value={values.age} onChange={update('age')} placeholder="Approximate age" /></label>}
      <label className="field-label">{kind === 'lost' ? 'Distinctive features' : 'Physical description'}<textarea rows={3} value={kind === 'lost' ? values.distinguishing_features : values.physical_description} onChange={update(kind === 'lost' ? 'distinguishing_features' : 'physical_description')} placeholder="Collar, markings, temperament, or anything that makes them recognizable" /></label>
      <label className="field-label">{kind === 'lost' ? 'Last seen location *' : 'Location found *'}<input required maxLength={255} value={values[locationKey]} onChange={update(locationKey)} placeholder="Street, neighborhood, or nearby landmark" /></label>
      <div className="form-row">
        <label className="field-label">{kind === 'lost' ? 'Date last seen *' : 'Date found *'}<input required type="date" max={today()} value={values[dateKey]} onChange={update(dateKey)} /></label>
        {kind === 'lost' && <label className="field-label">More details<textarea rows={2} value={values.description} onChange={update('description')} placeholder="Anything else neighbors should know?" /></label>}
        {kind === 'found' && <label className="field-label">Additional notes<textarea rows={2} value={values.additional_notes} onChange={update('additional_notes')} placeholder="Collar, behavior, or safe contact instructions" /></label>}
      </div>
      <div className="field-label"><span>Pin the location <small>(optional)</small></span><p className="field-hint">Choose a point on the map to help neighbors nearby. We only save coordinates you select.</p>
        <Suspense fallback={<MapLoading height={300} />}><MapPanel selected={selected} onSelect={(point) => { setSelected(point); setValues((current) => ({ ...current, latitude: point.latitude, longitude: point.longitude })) }} height={300} /></Suspense>
        {selected && <span className="selected-coordinates"><Check size={14} /> Location pinned · {selected.latitude}, {selected.longitude} <button type="button" onClick={() => { setSelected(null); setValues((current) => ({ ...current, latitude: '', longitude: '' })) }}>Remove</button></span>}
      </div>
      <label className="field-label">Pet photo <small>(JPEG, PNG or WebP, max 5 MB)</small>
        <span className="upload-box"><Upload size={19} /><strong>{file?.name || (currentPhoto ? 'Choose a new photo to replace the current one' : 'Choose a photo')}</strong><span>Photos help people recognize a pet more quickly.</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] || null)} /></span>
      </label>
      <div className="contact-preview"><ShieldCheck size={18} /><span>People can contact you using the phone number and email on your account: <strong>{user?.phone}</strong> · {user?.email}</span></div>
      <div className="form-actions"><Link className="button button-outline" to={edit ? '/dashboard' : '/browse'}>Cancel</Link><button className="button button-primary" disabled={busy}>{busy ? 'Saving report…' : edit ? 'Save changes' : 'Publish report'} <ArrowRight size={16} /></button></div>
    </form>
  </section>
}

export function PetDetailPage() {
  const { kind, id } = useParams()
  const [report, setReport] = useState(null)
  const [matches, setMatches] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    api(`/reports/${kind}/${id}`).then(({ report: value }) => setReport(value)).catch((cause) => setError(errorText(cause)))
  }, [kind, id])
  useEffect(() => {
    if (!localStorage.getItem('lostpet-token')) return
    api('/matches').then(({ matches: values }) => setMatches(values.filter((match) => String(match.lost_pet_id) === id || String(match.found_id) === id)))
      .catch((cause) => setError(errorText(cause)))
  }, [id])
  if (error) return <section className="page-section"><Notice>{error}</Notice><Link to="/browse" className="text-link">Back to reports</Link></section>
  if (!report) return <div className="page-loading">Loading pet details…</div>
  const isLost = kind === 'lost'
  const description = report.description || report.distinguishing_features || report.physical_description || report.additional_notes
  return <section className="page-section detail-page">
    <Link className="back-link" to="/browse"><ArrowLeft size={16} /> Back to reports</Link>
    <div className="detail-layout">
      <div className="detail-main">
        <div className="detail-photo">{report.photo ? <img src={photoUrl(report.photo)} alt={report.pet_name || report.pet_type} /> : <div className="photo-placeholder"><PawPrint size={54} /><span>No photo shared</span></div>}</div>
        <span className={`status-pill ${isLost ? 'status-lost' : 'status-found'}`}>{report.status}</span>
        <h1>{report.pet_name || `${report.pet_type} looking for their family`}</h1>
        <p className="detail-subtitle">{report.breed || report.pet_type}{report.gender && report.gender !== 'Unknown' ? ` · ${report.gender}` : ''}{report.age ? ` · ${report.age}` : ''}</p>
        <div className="detail-info-grid"><div><span className="detail-info-icon"><MapPin size={18} /></span><span><small>{isLost ? 'Last seen' : 'Found near'}</small><strong>{isLost ? report.last_seen_location : report.location_found}</strong></span></div><div><span className="detail-info-icon"><CalendarDays size={18} /></span><span><small>{isLost ? 'Last seen on' : 'Found on'}</small><strong>{showDate(isLost ? report.date_last_seen : report.date_found)}</strong></span></div></div>
        {report.color && <div className="detail-description"><h2>Looks and markings</h2><p>{report.color}{report.distinguishing_features ? ` · ${report.distinguishing_features}` : ''}</p></div>}
        {description && <div className="detail-description"><h2>A little more about this pet</h2><p>{description}</p></div>}
        {report.latitude != null && report.longitude != null && <div className="detail-description"><h2>Location on the map</h2><Suspense fallback={<MapLoading height={300} />}><MapPanel reports={[{ ...report, id, kind, latitude: report.latitude, longitude: report.longitude, location: report.location || report.last_seen_location || report.location_found }]} height={300} /></Suspense></div>}
        {matches.length > 0 && <div className="detail-description"><h2>Possible matches</h2><MatchList matches={matches} /></div>}
      </div>
      <aside className="contact-card"><span className="eyebrow">{isLost ? 'Help bring them home' : 'Help them find their people'}</span><h2>Know this pet?</h2><p>Get in touch with the person who shared this report. Please be kind and share only helpful information.</p><div className="contact-person"><span className="contact-avatar"><UserRound size={20} /></span><span><small>Reported by</small><strong>{report.reporter}</strong></span></div>
        {report.contactPhone && <a className="button button-primary button-full" href={`tel:${report.contactPhone}`}>Call {report.contactPhone}</a>}
        {report.contactEmail && <a className="button button-outline button-full" href={`mailto:${report.contactEmail}?subject=${encodeURIComponent(`About ${report.pet_name || 'your pet'} on LostPet Link`)}`}>Email reporter</a>}
        <p className="safety-note"><ShieldCheck size={15} /> Meet in a public place and verify ownership before arranging a reunion.</p>
      </aside>
    </div>
  </section>
}

function MatchList({ matches }) {
  return <div className="match-list">{matches.map((match) => <div className="match-row" key={match.id}>
    <span className="match-confidence">{match.confidence}%</span><span><strong>{match.pet_name || `${match.pet_type} match`}</strong><small>{Array.isArray(match.reasons) ? match.reasons.join(' · ') : ''}</small></span>
    <Link to={`/pet/${match.owns_lost ? 'found' : 'lost'}/${match.owns_lost ? match.found_id : match.lost_pet_id}`} aria-label="View possible match"><ArrowRight size={17} /></Link>
  </div>)}</div>
}

export function DashboardPage() {
  const { user, socket } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState(() => window.history.state?.usr?.message || '')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    api('/dashboard').then((value) => { setData(value); setError('') }).catch((cause) => setError(errorText(cause)))
  }, [refresh])
  useEffect(() => {
    if (!socket) return undefined
    const refreshData = (notification) => { setMessage(notification.message); setRefresh((value) => value + 1) }
    socket.on('notification', refreshData)
    return () => socket.off('notification', refreshData)
  }, [socket])
  const allReports = useMemo(() => [...(data?.lost || []), ...(data?.found || [])]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), [data])
  const markRead = async (id) => {
    try { await api(`/notifications/${id}/read`, { method: 'PATCH' }); setRefresh((value) => value + 1) }
    catch (cause) { setError(errorText(cause)) }
  }
  const updateStatus = async (kind, id, status) => {
    try { await api(`/reports/${kind}/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); setRefresh((value) => value + 1) }
    catch (cause) { setError(errorText(cause)) }
  }
  const remove = async (kind, id) => {
    if (!window.confirm('Delete this report? This can’t be undone.')) return
    try { await api(`/reports/${kind}/${id}`, { method: 'DELETE' }); setRefresh((value) => value + 1) }
    catch (cause) { setError(errorText(cause)) }
  }
  return <section className="page-section dashboard-page">
    <div className="dashboard-welcome"><div><span className="eyebrow">Your community dashboard</span><h1>Hi, {user?.fullName?.split(' ')[0]} <span>👋</span></h1><p>Here’s the latest on your neighborhood’s search.</p></div><Link to="/report/lost" className="button button-primary"><Plus size={17} /> Create a report</Link></div>
    {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
    {error && <Notice>{error}</Notice>}
    <div className="dashboard-stats"><div><span className="dashboard-stat-icon"><PawPrint size={19} /></span><span><strong>{data?.counts?.total ?? '—'}</strong><small>Your reports</small></span></div><div><span className="dashboard-stat-icon stat-icon-pink"><Search size={19} /></span><span><strong>{data?.matches?.length ?? '—'}</strong><small>Possible matches</small></span></div><div><span className="dashboard-stat-icon stat-icon-green"><Bell size={19} /></span><span><strong>{data?.notifications?.filter((item) => !item.is_read).length ?? '—'}</strong><small>New updates</small></span></div></div>
    <div className="dashboard-columns">
      <div className="dashboard-main"><div className="dashboard-panel panel">
        <div className="panel-heading"><div><span className="eyebrow">Your activity</span><h2>My pet reports</h2></div><Link to="/report/found" className="text-link"><Plus size={15} /> Add found pet</Link></div>
        {allReports.length ? <div className="dashboard-report-list">{allReports.map((report) => <DashboardReport key={`${report.kind}-${report.id}`} report={report} onStatus={updateStatus} onDelete={remove} />)}</div>
          : !error && <EmptyState title="Your reports will show up here" copy="Tell your neighborhood about a pet who needs help." action="Create a report" to="/report/lost" />}
      </div>
      <div className="dashboard-panel panel">
        <div className="panel-heading"><div><span className="eyebrow">The community is looking</span><h2>Possible matches</h2></div><Link to="/matches" className="text-link">See all <ArrowRight size={15} /></Link></div>
        {data?.matches?.length ? <MatchList matches={data.matches} /> : <p className="quiet-copy">When a report looks similar to yours, you’ll see it here. Matches compare animal type, breed, color, descriptions, and selected location.</p>}
      </div></div>
      <aside className="dashboard-side">
        <div className="dashboard-panel panel"><div className="panel-heading"><div><span className="eyebrow">Stay in the loop</span><h2>Notifications</h2></div><Bell size={18} /></div>
          {data?.notifications?.length ? <div className="notification-list">{data.notifications.slice(0, 8).map((notification) => <button className={`notification-item ${notification.is_read ? '' : 'notification-unread'}`} key={notification.id} onClick={() => markRead(notification.id)}><span className="notification-dot"></span><span><strong>{notification.type.replaceAll('_', ' ')}</strong><small>{notification.message}</small><small>{showDate(notification.created_at)}</small></span>{!notification.is_read && <span className="unread-label">Mark read</span>}</button>)}</div> : <p className="quiet-copy">No updates yet. We’ll let you know when the community has news.</p>}
        </div>
        <div className="dashboard-help"><span><HeartHandshake size={21} /></span><h3>Good things take a village.</h3><p>Every share and sighting helps one more pet find their way home.</p><Link to="/browse" className="text-link">Browse community reports <ArrowRight size={15} /></Link></div>
      </aside>
    </div>
  </section>
}

function DashboardReport({ report, onStatus, onDelete }) {
  const isLost = report.kind === 'lost'
  return <div className="dashboard-report">
    <Link className="dashboard-thumb" to={`/pet/${report.kind}/${report.id}`}>{report.photo ? <img src={photoUrl(report.photo)} alt="" /> : <PawPrint size={21} />}</Link>
    <div className="dashboard-report-info"><strong>{report.petName || `${report.petType} found`}</strong><span>{report.location}</span><small>{showDate(report.date)}</small></div>
    <span className={`status-pill ${isLost ? 'status-lost' : 'status-found'}`}>{report.status}</span>
    <div className="dashboard-report-actions"><Link to={`/report/${report.kind}/${report.id}`} aria-label="Edit report"><span className="action-text">Edit</span></Link>
      <label className="status-select" aria-label="Update report status"><select value={report.status} onChange={(event) => onStatus(report.kind, report.id, event.target.value)}>{(isLost ? ['Missing', 'Reunited', 'Closed'] : ['Looking for owner', 'Reunited', 'Closed']).map((status) => <option key={status} value={status}>{status}</option>)}</select><ChevronDown size={12} /></label>
      <button onClick={() => onDelete(report.kind, report.id)} aria-label="Delete report"><X size={16} /></button>
    </div>
  </div>
}

export function MatchesPage() {
  const [matches, setMatches] = useState([])
  const [error, setError] = useState('')
  useEffect(() => { api('/matches').then(({ matches: values }) => setMatches(values)).catch((cause) => setError(errorText(cause))) }, [])
  return <section className="page-section matches-page"><div className="page-intro"><span className="eyebrow">A closer look</span><h1>Possible matches</h1><p>These suggestions are based on shared report details, not image recognition. Check in directly to confirm.</p></div>
    {error && <Notice>{error}</Notice>}
    {matches.length ? <div className="matches-grid">{matches.map((match) => <div className="match-card panel" key={match.id}>
      <div className="match-card-top"><Sparkles size={17} /><strong>{match.confidence}% detail match</strong></div>
      <div className="match-pair">
        <Link to={`/pet/lost/${match.lost_pet_id}`}><div className="match-photo">{match.lost_photo ? <img src={photoUrl(match.lost_photo)} alt="" /> : <PawPrint size={25} />}</div><span>Missing · {match.pet_name || match.pet_type}</span></Link>
        <HeartHandshake size={21} />
        <Link to={`/pet/found/${match.found_id}`}><div className="match-photo">{match.found_photo ? <img src={photoUrl(match.found_photo)} alt="" /> : <PawPrint size={25} />}</div><span>Found · {match.pet_type}</span></Link>
      </div>
      <div className="match-reasons">{(Array.isArray(match.reasons) ? match.reasons : []).map((reason) => <span key={reason}><Check size={13} />{reason}</span>)}</div>
      <Link to={`/pet/${match.owns_lost ? 'found' : 'lost'}/${match.owns_lost ? match.found_id : match.lost_pet_id}`} className="button button-outline button-full">Review this match <ArrowRight size={15} /></Link>
    </div>)}</div> : !error && <EmptyState title="No possible matches right now" copy="We compare details like pet type, breed, color, description, and selected location. New matches appear as reports are added." action="Browse reports" to="/browse" />}
  </section>
}

export function ProfilePage() {
  const { user, setUser } = useAuth()
  const [values, setValues] = useState({ fullName: user?.fullName || '', email: user?.email || '', phone: user?.phone || '' })
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const result = await api('/auth/me', { method: 'PUT', body: JSON.stringify(values) })
      setUser(result.user)
      setNotice('Your profile has been updated.')
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  return <section className="page-section profile-page"><div className="page-intro"><span className="eyebrow">Your account</span><h1>Profile &amp; contact</h1><p>Keep your contact details up to date so neighbors can reach you about your reports.</p></div>
    <form className="profile-form panel" onSubmit={submit}>{error && <Notice>{error}</Notice>}{notice && <Notice tone="success">{notice}</Notice>}
      <label className="field-label">Full name<input required maxLength={120} value={values.fullName} onChange={(event) => setValues({ ...values, fullName: event.target.value })} /></label>
      <label className="field-label">Email address<input required type="email" value={values.email} onChange={(event) => setValues({ ...values, email: event.target.value })} /></label>
      <label className="field-label">Phone number<input required type="tel" value={values.phone} onChange={(event) => setValues({ ...values, phone: event.target.value })} /></label>
      <div className="contact-preview"><ShieldCheck size={18} /> Your phone and email are visible on your public pet reports.</div>
      <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'} <Check size={16} /></button>
    </form>
  </section>
}

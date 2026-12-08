import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Bell, CalendarDays, Check, CheckCircle2,
  ChevronDown, CircleHelp, Eye, EyeOff, HeartHandshake, MapPin, PawPrint,
  List, Map as MapIcon, Plus, Search, ShieldCheck, SlidersHorizontal, Sparkles,
  Upload, UserRound, X,
} from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { api, photoUrl } from '../services/api'
import { hasValidCoordinatePair } from '../utils/coordinates'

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
const showDateTime = (date) => date ? new Date(String(date).replace(' ', 'T')).toLocaleString(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
}) : 'Date not listed'
const errorText = (error) => error?.message || 'Something went wrong. Please try again.'
const distanceBetweenKm = (first, second) => {
  const radians = (degrees) => degrees * Math.PI / 180
  const latitudeDelta = radians(second.latitude - first.latitude)
  const longitudeDelta = radians(second.longitude - first.longitude)
  const arc = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(first.latitude)) * Math.cos(radians(second.latitude))
    * Math.sin(longitudeDelta / 2) ** 2
  const boundedArc = Math.min(1, Math.max(0, arc))
  return 6371 * 2 * Math.atan2(Math.sqrt(boundedArc), Math.sqrt(1 - boundedArc))
}

function Notice({ children, tone = 'error', onClose }) {
  if (!children) return null
  return <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    {tone === 'error' ? <CircleHelp size={18} /> : <CheckCircle2 size={18} />}
    <span>{children}</span>{onClose && <button type="button" onClick={onClose} aria-label="Dismiss"><X size={16} /></button>}
  </div>
}

function SectionHeading({ eyebrow, title, copy, link, to = '/browse' }) {
  return <div className="section-heading">
    <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2>{copy && <p>{copy}</p>}</div>
    {link && <Link className="text-link" to={to}>{link} <ArrowRight size={17} /></Link>}
  </div>
}

export function ReportCard({ report, compact = false }) {
  const isFound = report.kind === 'found' || report.status === 'Found'
  const statusLabel = report.status === 'Found' || report.kind === 'found' ? 'Found' : 'Missing'
  return <article className={`report-card ${compact ? 'report-card-compact' : ''}`}>
    <Link className="report-image" to={`/pet/${report.kind}/${report.id}`}>
      {report.photo
        ? <img src={photoUrl(report.photo)} alt={report.petName ? `${report.petName}, ${report.petType}` : `${report.petType} report`} loading="lazy" />
        : <div className="photo-placeholder"><PawPrint size={38} /><span>Photo not available</span></div>}
      <span className={`status-pill ${isFound ? 'status-found' : 'status-lost'}`}>{statusLabel}</span>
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

function HomeTipCard({ tip, kind }) {
  return <article className={`home-tip-card home-tip-${kind}`}>
    <div className="home-tip-visual" aria-hidden="true">
      {tip.icon}
      <span>Community tip</span>
    </div>
    <div className="home-tip-content">
      <h3>{tip.title}</h3>
      <p>{tip.copy}</p>
      <Link to={tip.to} className="text-link">{tip.action} <ArrowRight size={15} /></Link>
    </div>
  </article>
}

function HomeReportSection({ kind, reports, loading, failed }) {
  const isLost = kind === 'lost'
  const tips = isLost
    ? [
      { title: 'Check found reports', copy: 'A recently found pet may be near the last-seen area.', action: 'Browse found pets', to: '/browse?kind=found', icon: <MapPin size={35} /> },
      { title: 'Share the search', copy: 'A clear photo and last-seen location help neighbors recognize your pet.', action: 'Report a missing pet', to: '/report/lost', icon: <PawPrint size={35} /> },
      { title: 'Keep looking locally', copy: 'Browse community reports for nearby sightings and updates.', action: 'Browse all reports', to: '/browse', icon: <Search size={35} /> },
    ]
    : [
      { title: 'Look for a match', copy: 'Compare recent missing-pet reports with the pet you found.', action: 'Browse missing pets', to: '/browse?kind=lost', icon: <Search size={35} /> },
      { title: 'Include the location', copy: 'A clear location can help a family connect a sighting to their search.', action: 'Report a found pet', to: '/report/found', icon: <MapPin size={35} /> },
      { title: 'Share useful details', copy: 'Photos and simple details help neighbors recognize a pet.', action: 'Browse all reports', to: '/browse', icon: <HeartHandshake size={35} /> },
    ]
  return <section className={`section home-report-section ${isLost ? 'home-report-lost' : 'home-report-found'}`}>
    <SectionHeading
      eyebrow={isLost ? 'Help bring them home' : 'Help them find their people'}
      title={isLost ? 'Recently lost pets' : 'Recently found pets'}
      copy={isLost ? 'A familiar face could be closer than you think.' : 'Recently reported found pets and missing pets now marked found.'}
      link={`View all ${isLost ? 'lost' : 'found'} pets`}
      to={`/browse?kind=${kind}`}
    />
    {reports.length
      ? <div className="home-report-grid">
        {reports.slice(0, 4).map((report) => <ReportCard key={`${report.kind}-${report.id}`} report={report} compact />)}
        {tips.slice(0, Math.max(0, 4 - reports.length)).map((tip) => <HomeTipCard key={tip.title} tip={tip} kind={kind} />)}
      </div>
      : failed ? null
        : loading ? <div className="home-report-loading">Loading recent reports…</div>
          : <EmptyState
            title={isLost ? 'No missing pets reported yet' : 'No found pets reported yet'}
            copy="New community reports will appear here as soon as they are shared."
            action={isLost ? 'Report a missing pet' : 'Report a found pet'}
            to={`/report/${kind}`}
          />}
  </section>
}

export function HomePage() {
  const navigate = useNavigate()
  const [searchText, setSearchText] = useState('')
  const [stats, setStats] = useState(null)
  const [reports, setReports] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    Promise.all([api('/stats'), api('/reports')])
      .then(([statsData, reportData]) => { setStats(statsData); setReports(reportData.reports) })
      .catch((cause) => setError(errorText(cause)))
      .finally(() => setLoading(false))
  }, [])
  const lostReports = reports.filter((report) => report.kind === 'lost' && report.status === 'Missing')
  const foundReports = reports.filter((report) => report.kind === 'found' || report.status === 'Found')
  const submitSearch = (event) => {
    event.preventDefault()
    const search = searchText.trim()
    navigate(search ? `/browse?search=${encodeURIComponent(search)}` : '/browse')
  }
  return <>
    <section className="home-hero">
      <img className="home-hero-image" src="https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=2000&q=90" alt="A golden retriever standing with its owner" />
      <div className="home-hero-shade"></div>
      <div className="home-hero-inner">
        <div className="home-hero-copy">
          <span className="home-hero-label">LostPet Link community</span>
          <h1>Snap. Share.<br />Reunite.</h1>
          <p>One photo and a few details can help a lost pet find their way back to the people who love them.</p>
          <form className="home-search" role="search" onSubmit={submitSearch}>
            <Search size={19} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search by pet name, breed, or location"
              placeholder="Search by pet name, breed, or location"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <button type="submit" className="button button-primary">Search</button>
          </form>
        </div>
        <div className="home-start-panel">
          <h2>Start here</h2>
          <div className="home-action-options">
            <Link to="/report/lost" className="home-action-card home-action-lost">
              <Search size={43} strokeWidth={2.2} />
              <strong>I lost a pet</strong>
              <span>Report a missing pet</span>
            </Link>
            <Link to="/report/found" className="home-action-card home-action-found">
              <PawPrint size={43} strokeWidth={2.2} />
              <strong>I found a pet</strong>
              <span>Help them find home</span>
            </Link>
          </div>
          <Link to="/browse" className="home-start-link">Browse current reports <ArrowRight size={16} /></Link>
        </div>
      </div>
    </section>

    <section className="home-cta-strip">
      <p>Protect your pet. One photo can bring them home.</p>
      <Link to="/report/lost" className="button home-cta-button">Report a pet <ArrowRight size={16} /></Link>
    </section>

    <section className="stats-strip">
      <div className="stats-inner">
        <div className="stat-intro"><span className="eyebrow">Small acts, big reunions</span><strong>Neighbors helping<br />neighbors find their pets.</strong></div>
        <div className="stat-item"><span className="stat-number">{stats?.lostReports ?? '—'}</span><span>lost pet reports</span></div>
        <div className="stat-item"><span className="stat-number">{stats?.foundReports ?? '—'}</span><span>found pet reports</span></div>
        <div className="stat-item"><span className="stat-number">{stats?.foundLostReports ?? '—'}</span><span>missing pets marked found</span></div>
      </div>
    </section>

    {error && <div className="home-report-error"><Notice>{error}</Notice></div>}
    <HomeReportSection kind="lost" reports={lostReports} loading={loading} failed={Boolean(error)} />
    <HomeReportSection kind="found" reports={foundReports} loading={loading} failed={Boolean(error)} />

    <section className="home-community-cta home-safety-callout">
      <div><span className="eyebrow">Community safety</span><h2>A safer sighting starts with space.</h2><p>Stay at a safe distance, note the location, and check nearby reports before approaching.</p></div>
      <Link className="button button-outline" to="/browse">Browse nearby reports <ArrowRight size={16} /></Link>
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
      <div className="home-community-visual">
        <div className="home-community-visual-heading">
          <span className="home-community-visual-mark"><PawPrint size={21} /></span>
          <div><span className="eyebrow">Good things happen together</span><strong>Local help, one report at a time</strong></div>
        </div>
        <div className="home-community-highlights">
          <div className="home-community-highlight"><span><MapPin size={17} /></span><div><strong>Nearby reports</strong><small>Explore your local area.</small></div></div>
          <div className="home-community-highlight"><span><Search size={17} /></span><div><strong>Useful details</strong><small>Photos, dates, and locations.</small></div></div>
          <div className="home-community-highlight"><span><HeartHandshake size={17} /></span><div><strong>Shared effort</strong><small>Help a neighbor bring a pet home.</small></div></div>
        </div>
      </div>
      <div className="about-copy"><span className="eyebrow">A little hope goes a long way</span><h2>Because every pet<br />deserves to come home.</h2><p>LostPet Link is a caring neighborhood network built for those moments when a beloved pet goes missing—or a kind stranger finds one. We bring helpful information, local people, and a little hope together in one place.</p><Link to="/register" className="button button-primary">Be part of the good <ArrowRight size={16} /></Link></div>
    </section>
  </>
}

export function AboutPage() {
  const steps = [
    { title: 'Report', copy: 'Share information and a photo of a missing or found pet.', icon: <Plus size={19} /> },
    { title: 'Discover', copy: 'Browse community reports and explore nearby pet sightings.', icon: <Search size={19} /> },
    { title: 'Connect', copy: 'Find possible matches and contact the appropriate reporter.', icon: <HeartHandshake size={19} /> },
    { title: 'Reunite', copy: 'Help pets return safely to their families.', icon: <CheckCircle2 size={19} /> },
  ]
  const communityPillars = [
    { title: 'Clear sightings', copy: 'Share useful details to help neighbors recognize a pet.', icon: <CheckCircle2 size={18} /> },
    { title: 'Local discovery', copy: 'Explore community reports by location on the map.', icon: <MapPin size={18} /> },
    { title: 'Safer contact', copy: 'Reach the reporter and follow practical meetup guidance.', icon: <ShieldCheck size={18} /> },
  ]

  return <section className="about-page">
    <div className="about-page-hero">
      <div className="about-page-copy">
        <span className="eyebrow">About LostPet Link</span>
        <h1>Bringing Lost Pets Back Home</h1>
        <p>LostPet Link is a community-based platform designed to help reunite missing pets with their owners. By connecting pet owners, finders, and local communities, we make it easier to share information and locate missing animals.</p>
        <div className="about-page-actions">
          <Link to="/report/lost" className="button button-primary">Report a Missing Pet <ArrowRight size={16} /></Link>
          <Link to="/browse" className="button button-outline">Browse Lost &amp; Found</Link>
        </div>
      </div>
      <img src="https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=1200&q=85" alt="A golden retriever outdoors" loading="lazy" />
    </div>

    <div className="about-page-content">
      <section className="about-mission">
        <span className="eyebrow">Our mission</span>
        <h2>Neighbors can make the difference.</h2>
        <p>To help reunite lost pets with their families by providing an accessible platform where communities can share reports, exchange information, and work together.</p>
      </section>

      <section className="about-how">
        <div className="about-section-heading">
          <span className="eyebrow">How LostPet Link works</span>
          <h2>Four steps, one community.</h2>
        </div>
        <div className="about-steps">
          {steps.map((step, index) => <article className="about-step" key={step.title}>
            <span className="about-step-number">0{index + 1}</span>
            <span className="about-step-icon">{step.icon}</span>
            <h3>{step.title}</h3>
            <p>{step.copy}</p>
          </article>)}
        </div>
      </section>

      <section className="about-community">
        <div className="about-community-intro">
          <span className="about-community-icon"><MapPin size={21} /></span>
          <div><h2>Our community</h2><p>LostPet Link encourages responsible reporting and community participation. Every shared report and confirmed sighting can make a difference.</p></div>
        </div>
        <div className="about-community-pillars">
          {communityPillars.map((pillar) => <div className="about-community-pillar" key={pillar.title}>
            <span className="about-community-pillar-icon">{pillar.icon}</span>
            <div><h3>{pillar.title}</h3><p>{pillar.copy}</p></div>
          </div>)}
        </div>
      </section>

      <section className="about-page-cta">
        <div><span className="eyebrow">A little help goes a long way</span><h2>Every Pet Deserves to Come Home.</h2></div>
        <div className="about-page-actions">
          <Link to="/report/found" className="button button-primary">Report a Found Pet <ArrowRight size={16} /></Link>
          <Link to="/browse" className="button button-outline">Browse Lost &amp; Found</Link>
        </div>
      </section>
    </div>
  </section>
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
    search: searchParams.get('search') || '',
  })
  const [appliedTextFilters, setAppliedTextFilters] = useState({
    search: (searchParams.get('search') || '').trim(),
    location: '',
    breed: '',
    color: '',
  })
  const [searchCenter, setSearchCenter] = useState(null)
  const [distanceKm, setDistanceKm] = useState('')
  const [mapSearchResetKey, setMapSearchResetKey] = useState(0)
  const [reports, setReports] = useState([])
  const [view, setView] = useState('map')
  const [loadedKey, setLoadedKey] = useState('')
  const [error, setError] = useState('')
  const [resetMapToDefault, setResetMapToDefault] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedTextFilters({
        search: filters.search.trim(),
        location: filters.location.trim(),
        breed: filters.breed.trim(),
        color: filters.color.trim(),
      })
    }, 275)
    return () => window.clearTimeout(timer)
  }, [filters.search, filters.location, filters.breed, filters.color])

  const requestKey = useMemo(() => JSON.stringify({
    kind: filters.kind,
    petType: filters.petType,
    breed: appliedTextFilters.breed,
    color: appliedTextFilters.color,
    location: appliedTextFilters.location,
    date: filters.date,
    search: appliedTextFilters.search,
  }), [
    filters.kind,
    filters.petType,
    filters.date,
    appliedTextFilters.breed,
    appliedTextFilters.color,
    appliedTextFilters.location,
    appliedTextFilters.search,
  ])
  const requestFilters = JSON.parse(requestKey)

  useEffect(() => {
    const query = new URLSearchParams(Object.entries(JSON.parse(requestKey)).filter(([, value]) => value))
    let active = true
    api(`/reports?${query}`)
      .then(({ reports: results }) => {
        if (active) { setReports(results); setError(''); setLoadedKey(requestKey) }
      })
      .catch((cause) => {
        if (active) { setReports([]); setError(errorText(cause)); setLoadedKey(requestKey) }
      })
    return () => { active = false }
  }, [requestKey])
  const busy = loadedKey !== requestKey
  const visibleReports = useMemo(() => reports.filter((report) => !distanceKm || !searchCenter
    || !hasValidCoordinatePair(report.latitude, report.longitude)
    || distanceBetweenKm(searchCenter, { latitude: Number(report.latitude), longitude: Number(report.longitude) }) <= Number(distanceKm)),
  [reports, distanceKm, searchCenter])
  const reportsWithCoordinates = useMemo(
    () => visibleReports.filter((report) => hasValidCoordinatePair(report.latitude, report.longitude)),
    [visibleReports],
  )
  const unlocatedReportCount = visibleReports.length - reportsWithCoordinates.length
  const reportCountLabel = busy
    ? 'Updating…'
    : `${visibleReports.length} report${visibleReports.length === 1 ? '' : 's'}`
  const searchIsApplied = Boolean(requestFilters.search || requestFilters.breed) && !busy
  const focusReportId = searchIsApplied && reportsWithCoordinates.length === 1
    ? reportsWithCoordinates[0].id
    : null
  const hasActiveFilters = Object.values(requestFilters).some(Boolean) || Boolean(distanceKm) || Boolean(searchCenter)
  const unlocatedReportMessage = requestFilters.search
    ? `Found ${unlocatedReportCount} matching report${unlocatedReportCount === 1 ? '' : 's'} for "${requestFilters.search}", but ${unlocatedReportCount === 1 ? "it doesn't have" : "they don't have"} a pinned map location${unlocatedReportCount === 1 ? '' : 's'} yet.`
    : `${unlocatedReportCount} matching report${unlocatedReportCount === 1 ? '' : 's'} ${unlocatedReportCount === 1 ? "doesn't" : "don't"} have map coordinates yet.`
  const selectedMapLocation = useMemo(
    () => searchCenter ? { ...searchCenter, zoom: 14 } : undefined,
    [searchCenter],
  )
  const setFilter = (key, value) => {
    setError('')
    const nextFilters = { ...filters, [key]: value }
    setFilters((current) => current[key] === value ? current : ({ ...current, [key]: value }))
    setResetMapToDefault(!Object.values(nextFilters).some(Boolean) && !distanceKm && !searchCenter)
    if (key === 'kind') {
      const next = new URLSearchParams(searchParams)
      if (value) next.set('kind', value)
      else next.delete('kind')
      setSearchParams(next, { replace: true })
    }
  }
  const clearFilters = () => {
    setError('')
    setFilters({ kind: '', petType: '', breed: '', color: '', location: '', date: '', search: '' })
    setAppliedTextFilters({ search: '', location: '', breed: '', color: '' })
    setSearchCenter(null)
    setDistanceKm('')
    setResetMapToDefault(true)
    setMapSearchResetKey((current) => current + 1)
    setSearchParams(new URLSearchParams(), { replace: true })
  }
  const selectSearchLocation = (point, address) => {
    if (!point) {
      setSearchCenter(null)
      setDistanceKm('')
      setResetMapToDefault(!Object.values(filters).some(Boolean))
      return
    }
    setResetMapToDefault(false)
    setSearchCenter({ latitude: Number(point.latitude), longitude: Number(point.longitude), address })
  }
  const submitBrowseSearch = (event) => {
    event.preventDefault()
    setAppliedTextFilters({
      search: filters.search.trim(),
      location: filters.location.trim(),
      breed: filters.breed.trim(),
      color: filters.color.trim(),
    })
  }
  return <section className="page-section browse-page discovery-page">
    <div className="discovery-heading">
      <div className="page-intro"><span className="eyebrow">The neighborhood board</span><h1>Lost &amp; Found</h1><p>Explore local reports and help connect pets with the people who miss them.</p></div>
      <div className="discovery-view-toggle" role="group" aria-label="Choose report view">
        <button type="button" className={view === 'list' ? 'is-active' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={17} /> List</button>
        <button type="button" className={view === 'map' ? 'is-active' : ''} aria-pressed={view === 'map'} onClick={() => setView('map')}><MapIcon size={17} /> Map</button>
      </div>
    </div>
    <div className="discovery-layout">
      <aside className="filter-panel discovery-filters">
        <div className="filter-title"><SlidersHorizontal size={17} /><strong>Filter reports</strong></div>
        <label className="field-label">Looking for
          <select value={filters.kind} onChange={(event) => setFilter('kind', event.target.value)}>
            <option value="">All Reports</option><option value="lost">Missing Pets</option><option value="found">Found Pets</option>
          </select>
        </label>
        <label className="field-label">Location<input value={filters.location} onChange={(event) => setFilter('location', event.target.value)} placeholder="City or neighborhood" /><small>Matches report locations. Use the map search to set a distance center.</small></label>
        <label className="field-label">Date reported<input type="date" value={filters.date} onChange={(event) => setFilter('date', event.target.value)} /></label>
        <label className="field-label">Distance
          <select value={distanceKm} disabled={!searchCenter} onChange={(event) => setDistanceKm(event.target.value)}>
            <option value="">Any distance</option><option value="5">Within 5 km</option><option value="10">Within 10 km</option><option value="25">Within 25 km</option><option value="50">Within 50 km</option>
          </select>
          <small>{searchCenter ? `Radius centered on ${searchCenter.address || 'your selected location'}.` : 'Choose a map address or use Near me to set the radius center.'}</small>
        </label>
        <label className="field-label">Pet type
          <select value={filters.petType} onChange={(event) => setFilter('petType', event.target.value)}>
            <option value="">Any type</option><option>Dog</option><option>Cat</option><option>Other</option>
          </select>
        </label>
        <label className="field-label">Breed<input value={filters.breed} onChange={(event) => setFilter('breed', event.target.value)} placeholder="e.g. tabby, beagle" /></label>
        <label className="field-label">Color<input value={filters.color} onChange={(event) => setFilter('color', event.target.value)} placeholder="e.g. black, calico" /></label>
        <button type="button" className="button button-outline filter-reset" onClick={clearFilters}>Clear filters</button>
      </aside>
      <div className="discovery-results">
        <form className="browse-search discovery-search" role="search" onSubmit={submitBrowseSearch}><Search size={19} aria-hidden="true" /><input type="search" aria-label="Search by pet name or breed" value={filters.search} onChange={(event) => setFilter('search', event.target.value)} placeholder="Search by pet name or breed" /><span aria-live="polite">{reportCountLabel}</span></form>
        {error && <Notice>{error}</Notice>}
        {view === 'map'
          ? <>
            <div className="discovery-map" aria-busy={busy}>
              <Suspense fallback={<MapLoading height={620} />}>
                <MapPanel reports={busy ? [] : visibleReports} selected={selectedMapLocation} searchable onLocationSearch={selectSearchLocation} searchResetKey={mapSearchResetKey} focusReportId={busy ? null : focusReportId} searchActive={searchIsApplied} resetToDefault={resetMapToDefault && !hasActiveFilters} height={620} />
              </Suspense>
              {busy && <div className="discovery-map-status" role="status">{loadedKey ? 'Updating map results…' : 'Loading reports…'}</div>}
            </div>
            {!busy && <>
              <div className="map-legend discovery-legend"><span><i className="legend-dot dot-lost"></i> Missing pets</span><span><i className="legend-dot dot-found"></i> Found pets</span><small>{reportsWithCoordinates.length} report{reportsWithCoordinates.length === 1 ? '' : 's'} with pinned location{reportsWithCoordinates.length === 1 ? '' : 's'}</small></div>
              {unlocatedReportCount > 0 && <div className="discovery-map-note" role="status">
                <MapPin size={17} aria-hidden="true" />
                <span className="discovery-map-note-message">{unlocatedReportMessage}</span>
                <span aria-hidden="true">—</span>
                <button type="button" aria-label="Switch to List view" onClick={() => setView('list')}>Switch to List view <ArrowRight size={15} /></button>
              </div>}
              {!error && !visibleReports.length && <p className="discovery-map-empty" role="status">No reports match these filters. Try another location or clear a filter.</p>}
            </>}
          </>
          : busy
            ? <div className="page-loading">Finding reports…</div>
            : visibleReports.length
              ? <div className="discovery-report-grid">{visibleReports.map((report) => <ReportCard key={`${report.kind}-${report.id}`} report={report} />)}</div>
              : !error && <EmptyState title="No reports match those filters" copy="Try a nearby area or clear one of your filters. Every search helps." action="Report a pet" to="/report/lost" />}
      </div>
    </div>
  </section>
}

export function AuthPage({ mode }) {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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
      <label className="field-label">Password
        <span className="password-input"><input required type={showPassword ? 'text' : 'password'} minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={values.password} onChange={update('password')} placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'} />
          <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
        </span>
      </label>
      {mode === 'register' && <>
        <p className="password-hint">Use at least 8 characters. Passwords are securely hashed before storage.</p>
        <label className="field-label">Confirm password
          <span className="password-input"><input required type={showPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={values.confirm} onChange={update('confirm')} placeholder="Type your password again" /></span>
        </label>
      </>}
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
          latitude: report.latitude ?? '',
          longitude: report.longitude ?? '',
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
      {kind === 'lost'
        ? <label className="field-label">Pet’s name *<input required maxLength={100} value={values.pet_name} onChange={update('pet_name')} placeholder="What do they answer to?" /></label>
        : <label className="field-label">Pet’s name <small>(if known)</small><input maxLength={100} value={values.pet_name} onChange={update('pet_name')} placeholder="If you know their name" /></label>}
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
      <div className="field-label"><span>Pin the location <small>(optional)</small></span><p className="field-hint">Search for a place or choose and drag the map pin. Selected coordinates are saved with your report.</p>
        <Suspense fallback={<MapLoading height={300} />}><MapPanel selected={selected} searchable onSelect={(point, address) => {
          setSelected(point)
          setValues((current) => ({
            ...current,
            latitude: point.latitude,
            longitude: point.longitude,
            ...(address ? { [locationKey]: address.slice(0, 255) } : {}),
          }))
        }} height={300} /></Suspense>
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
  const isFound = !isLost || report.status === 'Found'
  const reportTerm = isFound ? 'found' : 'missing'
  const description = report.description || report.distinguishing_features || report.physical_description || report.additional_notes
  const contactEmail = typeof report.contactEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(report.contactEmail)
    ? report.contactEmail
    : ''
  const petLabel = report.pet_name || `${report.pet_type} report`
  const emailSubject = `Question about ${petLabel} on LostPet Link`
  const emailBody = `Hello ${report.reporter || 'there'},\n\nI saw your ${reportTerm} pet report for ${petLabel} (report #${id}). I may have some information that could help.\n\nPlease reply when convenient. Thank you for looking out for this pet.\n\n`
  const gmailCompose = `https://mail.google.com/mail/?${new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: contactEmail,
    su: emailSubject,
    body: emailBody,
  })}`
  const mailto = `mailto:${encodeURIComponent(contactEmail)}?${new URLSearchParams({
    subject: emailSubject,
    body: emailBody,
  })}`
  return <section className="page-section detail-page">
    <Link className="back-link" to="/browse"><ArrowLeft size={16} /> Back to reports</Link>
    <div className="detail-layout">
      <div className="detail-main">
        <div className="detail-photo">{report.photo ? <img src={photoUrl(report.photo)} alt={report.pet_name || report.pet_type} /> : <div className="photo-placeholder"><PawPrint size={54} /><span>No photo shared</span></div>}</div>
        <span className={`status-pill ${isFound ? 'status-found' : 'status-lost'}`}>{report.status}</span>
        <h1>{report.pet_name || `${report.pet_type} looking for their family`}</h1>
        <p className="detail-subtitle">{report.breed || report.pet_type}{report.gender && report.gender !== 'Unknown' ? ` · ${report.gender}` : ''}{report.age ? ` · ${report.age}` : ''}</p>
        <div className="detail-info-grid"><div><span className="detail-info-icon"><MapPin size={18} /></span><span><small>{isLost ? 'Last seen' : 'Found near'}</small><strong>{isLost ? report.last_seen_location : report.location_found}</strong></span></div><div><span className="detail-info-icon"><CalendarDays size={18} /></span><span><small>{isLost ? 'Last seen on' : 'Found on'}</small><strong>{showDate(isLost ? report.date_last_seen : report.date_found)}</strong></span></div></div>
        {report.color && <div className="detail-description"><h2>Looks and markings</h2><p>{report.color}{report.distinguishing_features ? ` · ${report.distinguishing_features}` : ''}</p></div>}
        {description && <div className="detail-description"><h2>A little more about this pet</h2><p>{description}</p></div>}
        {report.latitude != null && report.longitude != null && <div className="detail-description"><h2>Location on the map</h2><Suspense fallback={<MapLoading height={300} />}><MapPanel reports={[{ ...report, id, kind, latitude: report.latitude, longitude: report.longitude, location: report.location || report.last_seen_location || report.location_found }]} height={300} /></Suspense></div>}
        {matches.length > 0 && <div className="detail-description"><h2>Possible matches</h2><MatchList matches={matches} /></div>}
      </div>
      <aside className="contact-card"><span className="eyebrow">{isFound ? 'Help them find their people' : 'Help bring them home'}</span><h2>Know this pet?</h2><p>Get in touch with the person who shared this report. Please be kind and share only helpful information.</p><div className="contact-person"><span className="contact-avatar"><UserRound size={20} /></span><span><small>Reported by</small><strong>{report.reporter}</strong></span></div>
        {report.contactPhone && <a className="button button-primary button-full" href={`tel:${report.contactPhone}`}>Call {report.contactPhone}</a>}
        {contactEmail ? <>
          <a className="button button-outline button-full" href={gmailCompose} target="_blank" rel="noopener noreferrer">Email reporter</a>
          <a className="email-fallback" href={mailto}>Use your email app instead</a>
        </> : <p className="contact-unavailable">The reporter’s email address is unavailable.</p>}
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
  const [busyAction, setBusyAction] = useState('')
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
  const unreadCount = data?.unreadNotificationCount ?? (data?.notifications?.filter((item) => !item.is_read).length ?? 0)
  const performAction = async (key, request, successMessage) => {
    if (busyAction) return
    setBusyAction(key)
    setError('')
    setMessage('')
    try {
      await request()
      setMessage(successMessage)
      if (key.startsWith('notification-')) window.dispatchEvent(new Event('lostpet:notifications-read'))
      setRefresh((value) => value + 1)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusyAction('')
    }
  }
  const markRead = (id) => performAction(`notification-${id}`,
    () => api(`/notifications/${id}/read`, { method: 'PATCH' }), 'Notification marked as read.')
  const markAllRead = () => performAction('notifications-all',
    () => api('/notifications/read-all', { method: 'PATCH' }), 'All notifications marked as read.')
  const updateStatus = (kind, id, status) => {
    if (status === 'Found' && !window.confirm('Confirm this pet has been found?')) return
    return performAction(`report-status-${kind}-${id}`,
      () => api(`/reports/${kind}/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
      status === 'Found' ? 'Report marked as found.' : 'Report status updated.')
  }
  const remove = (kind, id) => {
    if (!window.confirm('Delete this report? This can’t be undone.')) return
    return performAction(`report-delete-${kind}-${id}`,
      () => api(`/reports/${kind}/${id}`, { method: 'DELETE' }), 'Report deleted.')
  }
  return <section className="page-section dashboard-page">
    <div className="dashboard-welcome"><div><span className="eyebrow">Your community dashboard</span><h1>Hi, {user?.fullName?.split(' ')[0]} <span>👋</span></h1><p>Here’s the latest on your neighborhood’s search.</p></div><Link to="/report/lost" className="button button-primary"><Plus size={17} /> Create a report</Link></div>
    {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
    {error && <Notice>{error}</Notice>}
    <div className="dashboard-stats"><div><span className="dashboard-stat-icon"><PawPrint size={19} /></span><span><strong>{data?.counts?.total ?? '—'}</strong><small>Your reports</small></span></div><div><span className="dashboard-stat-icon stat-icon-pink"><Search size={19} /></span><span><strong>{data?.matches?.length ?? '—'}</strong><small>Possible matches</small></span></div><div><span className="dashboard-stat-icon stat-icon-green"><Bell size={19} /></span><span><strong>{data?.unreadNotificationCount ?? (data ? unreadCount : '—')}</strong><small>New updates</small></span></div></div>
    <div className="dashboard-columns">
      <div className="dashboard-main"><div className="dashboard-panel panel">
        <div className="panel-heading"><div><span className="eyebrow">Your activity</span><h2>My pet reports</h2></div><Link to="/report/found" className="text-link"><Plus size={15} /> Add found pet</Link></div>
        {allReports.length ? <div className="dashboard-report-list">{allReports.map((report) => <DashboardReport key={`${report.kind}-${report.id}`} report={report} onStatus={updateStatus} onDelete={remove} busy={Boolean(busyAction)} />)}</div>
          : !error && <EmptyState title="Your reports will show up here" copy="Tell your neighborhood about a pet who needs help." action="Create a report" to="/report/lost" />}
      </div>
      <div className="dashboard-panel panel">
        <div className="panel-heading"><div><span className="eyebrow">The community is looking</span><h2>Possible matches</h2></div><Link to="/matches" className="text-link">See all <ArrowRight size={15} /></Link></div>
        {data?.matches?.length ? <MatchList matches={data.matches} /> : <p className="quiet-copy">When a report looks similar to yours, you’ll see it here. Matches compare animal type, breed, color, descriptions, and selected location.</p>}
      </div></div>
      <aside className="dashboard-side">
        <div className="dashboard-panel panel"><div className="panel-heading"><div><span className="eyebrow">Stay in the loop</span><h2>Notifications <span className="notification-count">{unreadCount}</span></h2></div>
          {Number(unreadCount) > 0 && <button type="button" className="text-button" onClick={markAllRead} disabled={Boolean(busyAction)}>{busyAction === 'notifications-all' ? 'Marking…' : 'Mark all read'}</button>}
        </div>
          {data?.notifications?.length ? <div className="notification-list">{data.notifications.slice(0, 8).map((notification) => {
            const reportId = notification.related_lost_pet_id || notification.related_found_pet_id
            const reportKind = notification.related_lost_pet_id ? 'lost' : 'found'
            const target = notification.type === 'possible_match'
              ? '/matches'
              : reportId ? `/pet/${reportKind}/${reportId}` : '/dashboard'
            return <div className={`notification-item ${notification.is_read ? '' : 'notification-unread'}`} key={notification.id}>
              <span className="notification-dot"></span>
              <Link className="notification-link" to={target} onClick={() => { if (!notification.is_read) markRead(notification.id) }}>
                <strong>{notification.type.replaceAll('_', ' ')}</strong>
                <small>{notification.message}</small>
                <small>{showDateTime(notification.created_at)}</small>
              </Link>
              {!notification.is_read && <button type="button" className="unread-label" onClick={() => markRead(notification.id)} disabled={Boolean(busyAction)}>{busyAction === `notification-${notification.id}` ? 'Marking…' : 'Mark read'}</button>}
            </div>
          })}</div> : <p className="quiet-copy">No updates yet. We’ll let you know when the community has news.</p>}
        </div>
        <div className="dashboard-help"><span><HeartHandshake size={21} /></span><h3>Good things take a village.</h3><p>Every share and sighting helps one more pet find their way home.</p><Link to="/browse" className="text-link">Browse community reports <ArrowRight size={15} /></Link></div>
      </aside>
    </div>
  </section>
}

function DashboardReport({ report, onStatus, onDelete, busy }) {
  const isFound = report.kind === 'found' || report.status === 'Found'
  return <div className="dashboard-report">
    <Link className="dashboard-thumb" to={`/pet/${report.kind}/${report.id}`}>{report.photo ? <img src={photoUrl(report.photo)} alt="" /> : <PawPrint size={21} />}</Link>
    <div className="dashboard-report-info"><strong>{report.petName || `${report.petType} found`}</strong><span>{report.location}</span><small>{showDate(report.date)}</small></div>
    <span className={`status-pill ${isFound ? 'status-found' : 'status-lost'}`}>{report.status}</span>
    <div className="dashboard-report-actions"><Link to={`/report/${report.kind}/${report.id}`} aria-label="Edit report"><span className="action-text">Edit</span></Link>
      {report.status !== 'Found' && report.status !== 'Closed' && <button type="button" className="dashboard-found-button" disabled={busy} onClick={() => onStatus(report.kind, report.id, 'Found')}><CheckCircle2 size={14} /> Mark as found</button>}
      <label className="status-select" aria-label={`Update status for ${report.petName || report.petType}`}><select value={report.status} disabled={busy} onChange={(event) => onStatus(report.kind, report.id, event.target.value)} aria-label="Update report status">{(report.kind === 'lost' ? ['Missing', 'Found', 'Closed'] : ['Looking for owner', 'Found', 'Closed']).map((status) => <option key={status} value={status}>{status}</option>)}</select><ChevronDown size={12} /></label>
      <button type="button" className="dashboard-delete-button" disabled={busy} onClick={() => onDelete(report.kind, report.id)} aria-label="Delete report"><X size={16} /></button>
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

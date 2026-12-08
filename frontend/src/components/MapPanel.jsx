import { useEffect, useMemo, useRef, useState } from 'react'
import { divIcon } from 'leaflet'
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Crosshair, Search, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { photoUrl } from '../services/api'
import { hasValidCoordinatePair } from '../utils/coordinates'
import 'leaflet/dist/leaflet.css'

const defaultCenter = [10.3157, 123.8854]
// Keep public Photon autocomplete requests to at most one per second while typing.
const searchDelay = 1000

function MapEvents({ onSelect }) {
  useMapEvents({
    click(event) {
      onSelect?.({ latitude: Number(event.latlng.lat.toFixed(6)), longitude: Number(event.latlng.lng.toFixed(6)) })
    },
  })
  return null
}

function MapViewport({ reports, selected, focusReportId, searchActive, resetToDefault }) {
  const map = useMap()
  useEffect(() => {
    const focusedReport = reports.find((report) => String(report.id) === String(focusReportId))
    if (focusedReport) {
      map.flyTo([Number(focusedReport.latitude), Number(focusedReport.longitude)], 15, { duration: 0.65 })
      return
    }

    const points = reports.map((report) => [Number(report.latitude), Number(report.longitude)])
    if (searchActive && points.length > 1) {
      map.fitBounds(points, { padding: [48, 48], maxZoom: 14, duration: 0.65 })
      return
    }
    if (resetToDefault) {
      map.flyTo(defaultCenter, 12, { duration: 0.65 })
      return
    }
    if (selected) {
      map.flyTo([Number(selected.latitude), Number(selected.longitude)], selected.zoom || 14, { duration: 0.5 })
      return
    }

    if (points.length > 1) map.fitBounds(points, { padding: [48, 48], maxZoom: 13, duration: 0.65 })
    else if (points.length === 1) map.flyTo(points[0], 12, { duration: 0.5 })
    else map.flyTo(defaultCenter, 12, { duration: 0.65 })
  }, [map, reports, selected, focusReportId, searchActive, resetToDefault])
  return null
}

function ReportMarker({ report, focused }) {
  const marker = useRef(null)
  const wasFocused = useRef(false)
  const isFound = report.map_kind === 'found' || report.kind === 'found' || report.status === 'Found'

  useEffect(() => {
    if (focused) marker.current?.openPopup()
    else if (wasFocused.current) marker.current?.closePopup()
    wasFocused.current = focused
  }, [focused])

  return <CircleMarker
    ref={marker}
    center={[Number(report.latitude), Number(report.longitude)]}
    radius={8}
    pathOptions={{
      color: isFound ? '#255f8a' : '#b83834',
      fillColor: isFound ? '#397fae' : '#d64b45',
      fillOpacity: 0.95,
      weight: 2,
    }}
  >
    <Popup minWidth={220}>
      <div className="map-report-popup">
        {report.photo && <img src={photoUrl(report.photo)} alt="" />}
        <span className={`map-popup-status ${isFound ? 'map-popup-found' : 'map-popup-lost'}`}>
          {isFound ? 'Found pet' : 'Missing pet'}
        </span>
        <strong>{report.pet_name || report.petName || `${report.petType || report.pet_type} ${isFound ? 'found' : 'missing'}`}</strong>
        <span>{report.breed || report.petType || report.pet_type}</span>
        <small>{report.location || report.last_seen_location || report.location_found || 'Location not listed'}</small>
        {(report.created_at || report.date || report.date_last_seen || report.date_found) && <small>Reported {formatReportDate(report.created_at || report.date || report.date_last_seen || report.date_found)}</small>}
        <Link to={`/pet/${report.kind}/${report.id}`}>View details</Link>
      </div>
    </Popup>
  </CircleMarker>
}

function formatReportDate(value) {
  const dateValue = String(value || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return ''
  const date = new Date(`${dateValue}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function SelectedMarker({ selected, onSelect, icon }) {
  const marker = useRef(null)
  return <Marker
    ref={marker}
    position={[Number(selected.latitude), Number(selected.longitude)]}
    icon={icon}
    draggable={Boolean(onSelect)}
    eventHandlers={{
      dragend() {
        const point = marker.current?.getLatLng()
        if (point) onSelect?.({
          latitude: Number(point.lat.toFixed(6)),
          longitude: Number(point.lng.toFixed(6)),
        }, selected.address || '')
      },
    }}
  />
}

function LocationSearch({ onSelect, onClear, initialQuery = '' }) {
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState([])
  const [state, setState] = useState('idle')
  const [locationError, setLocationError] = useState('')
  const [isLocating, setIsLocating] = useState(false)
  const selectedSuggestion = useRef(initialQuery)

  useEffect(() => {
    const search = query.trim()
    if (search.length < 3 || search === selectedSuggestion.current) return undefined

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setState('loading')
      try {
        const url = new URL('https://photon.komoot.io/api/')
        url.searchParams.set('q', search)
        url.searchParams.set('limit', '5')
        url.searchParams.set('lang', 'en')
        url.searchParams.set('lat', String(defaultCenter[0]))
        url.searchParams.set('lon', String(defaultCenter[1]))
        const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
        if (!response.ok) throw new Error('Location search is temporarily unavailable.')
        const data = await response.json()
        const places = (data.features || []).map((feature) => {
          const properties = feature.properties || {}
          const label = [...new Set([
            properties.name,
            properties.street,
            properties.city || properties.locality,
            properties.district,
            properties.state,
            properties.country,
          ].filter(Boolean))]
            .join(', ')
          return {
            label,
            latitude: Number(feature.geometry.coordinates[1].toFixed(6)),
            longitude: Number(feature.geometry.coordinates[0].toFixed(6)),
          }
        }).filter((place) => place.label && Number.isFinite(place.latitude) && Number.isFinite(place.longitude))
        setResults(places)
        setState(places.length ? 'results' : 'empty')
      } catch (error) {
        if (error.name === 'AbortError') return
        setResults([])
        setState('error')
      }
    }, searchDelay)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const choose = (place) => {
    selectedSuggestion.current = place.label
    setQuery(place.label)
    setResults([])
    setState('idle')
    setLocationError('')
    onSelect?.({ ...place, zoom: 15 }, place.label)
  }

  const useMyLocation = () => {
    setLocationError('')
    setResults([])
    setState('idle')
    if (!navigator.geolocation) {
      setLocationError('Your browser does not support location access. Search for a nearby place instead.')
      return
    }

    setIsLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = {
          latitude: Number(coords.latitude.toFixed(6)),
          longitude: Number(coords.longitude.toFixed(6)),
          zoom: 15,
        }
        const label = 'My location'
        selectedSuggestion.current = label
        setQuery(label)
        setIsLocating(false)
        setLocationError('')
        onSelect?.(point, label)
      },
      (error) => {
        setIsLocating(false)
        setLocationError(error.code === 1
          ? 'Location access was denied. Allow it in your browser settings and try again.'
          : error.code === 3
            ? 'The location request timed out. Try again or search for a place.'
            : 'Your location is unavailable. Try searching for a nearby place instead.')
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  return <div className="map-search">
    <div className="map-search-controls">
      <label className="map-search-field">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => {
            selectedSuggestion.current = ''
            setQuery(event.target.value)
            setResults([])
            setState('idle')
            setLocationError('')
          }}
          placeholder="Search a city, street, or address"
          aria-label="Search a location"
          aria-autocomplete="list"
          aria-expanded={results.length > 0}
        />
        {query && <button type="button" onClick={() => { selectedSuggestion.current = ''; setQuery(''); setResults([]); setState('idle'); setLocationError(''); onClear?.() }} aria-label="Clear location search"><X size={16} /></button>}
      </label>
      <button type="button" className="map-near-me" onClick={useMyLocation} disabled={isLocating} aria-label="Use my location" title="Use my location">
        <Crosshair size={16} aria-hidden="true" /><span>{isLocating ? 'Locating…' : 'Near me'}</span>
      </button>
    </div>
    {state === 'loading' && <p className="map-search-status" role="status">Searching locations…</p>}
    {state === 'empty' && <p className="map-search-status" role="status">No locations found. Try a nearby city or a more specific address.</p>}
    {state === 'error' && <p className="map-search-status map-search-error" role="alert">Location search failed. Check your connection and try again.</p>}
    {locationError && <p className="map-search-status map-search-error" role="alert">{locationError}</p>}
    {results.length > 0 && <ul className="map-search-results" role="listbox" aria-label="Location suggestions">
      {results.map((place) => <li key={`${place.latitude},${place.longitude},${place.label}`}>
        <button type="button" role="option" onClick={() => choose(place)}>{place.label}</button>
      </li>)}
    </ul>}
    <span className="map-search-attribution">Location results by Photon / OpenStreetMap</span>
  </div>
}

export default function MapPanel({
  reports = [],
  selected,
  onSelect,
  onLocationSearch,
  searchResetKey = 0,
  focusReportId,
  searchActive = false,
  resetToDefault = false,
  height = 380,
  searchable = false,
}) {
  const [searchSelection, setSearchSelection] = useState(null)
  const searchedLocation = searchSelection?.resetKey === searchResetKey ? searchSelection.point : null
  const activeSelection = selected || searchedLocation
  const locatedReports = useMemo(
    () => reports.filter((report) => hasValidCoordinatePair(report.latitude, report.longitude)),
    [reports],
  )
  const center = useMemo(() => activeSelection
    ? [Number(activeSelection.latitude), Number(activeSelection.longitude)]
    : defaultCenter, [activeSelection])
  const selectedIcon = useMemo(() => divIcon({
    className: 'selected-map-marker',
    html: '<span></span>',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  }), [])
  const selectLocation = (point, address) => {
    onLocationSearch?.(point, address)
    if (onSelect) onSelect(point, address)
    else setSearchSelection({ resetKey: searchResetKey, point: { ...point, address } })
  }
  const clearLocationSearch = () => {
    onLocationSearch?.(null, '')
    setSearchSelection({ resetKey: searchResetKey, point: null })
  }

  return <div className={searchable ? 'map-panel map-panel-searchable' : 'map-panel'}>
    {searchable && <LocationSearch key={`${searchResetKey}-${selected?.address || selected?.label || ''}`} onSelect={selectLocation} onClear={clearLocationSearch} initialQuery={selected?.address || selected?.label || ''} />}
    <div className="map-wrap" style={{ height }}>
      <MapContainer center={center} zoom={activeSelection ? activeSelection.zoom || 14 : resetToDefault ? 12 : 6} scrollWheelZoom className="leaflet-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapEvents onSelect={onSelect} />
        <MapViewport reports={locatedReports} selected={activeSelection} focusReportId={focusReportId} searchActive={searchActive} resetToDefault={resetToDefault} />
        {locatedReports.map((report) => (
          <ReportMarker
            key={`${report.kind}-${report.id}`}
            report={report}
            focused={String(report.id) === String(focusReportId)}
          />
        ))}
        {activeSelection && <SelectedMarker selected={activeSelection} onSelect={onSelect} icon={selectedIcon} />}
      </MapContainer>
    </div>
  </div>
}

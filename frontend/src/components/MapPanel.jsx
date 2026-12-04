import { useEffect, useMemo } from 'react'
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

function MapEvents({ onSelect }) {
  useMapEvents({
    click(event) {
      onSelect?.({ latitude: Number(event.latlng.lat.toFixed(6)), longitude: Number(event.latlng.lng.toFixed(6)) })
    },
  })
  return null
}

function FitMarkers({ reports }) {
  const map = useMap()
  useEffect(() => {
    const points = reports
      .filter((report) => report.latitude != null && report.longitude != null)
      .map((report) => [Number(report.latitude), Number(report.longitude)])
    if (points.length > 1) map.fitBounds(points, { padding: [24, 24], maxZoom: 12 })
    else if (points.length === 1) map.setView(points[0], 12)
  }, [map, reports])
  return null
}

export default function MapPanel({ reports = [], selected, onSelect, height = 380 }) {
  const center = useMemo(() => selected
    ? [Number(selected.latitude), Number(selected.longitude)]
    : reports.find((report) => report.latitude != null && report.longitude != null)
      ? [Number(reports.find((report) => report.latitude != null && report.longitude != null).latitude),
        Number(reports.find((report) => report.latitude != null && report.longitude != null).longitude)]
      : [20, 0], [reports, selected])

  return (
    <div className="map-wrap" style={{ height }}>
      <MapContainer center={center} zoom={selected ? 12 : 2} scrollWheelZoom className="leaflet-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapEvents onSelect={onSelect} />
        <FitMarkers reports={reports} />
        {reports.filter((report) => report.latitude != null && report.longitude != null).map((report) => (
          <CircleMarker
            key={`${report.kind}-${report.id}`}
            center={[Number(report.latitude), Number(report.longitude)]}
            radius={8}
            pathOptions={{ color: report.kind === 'lost' ? '#e37b72' : '#4f9e89', fillOpacity: 0.9 }}
          >
            <Tooltip>
              <strong>{report.pet_name || report.petName || `${report.petType || report.pet_type} found`}</strong>
              <span>{report.location || report.last_seen_location || report.location_found}</span>
            </Tooltip>
          </CircleMarker>
        ))}
        {selected && <CircleMarker center={center} radius={9} pathOptions={{ color: '#427a91', fillOpacity: 0.5 }} />}
      </MapContainer>
    </div>
  )
}

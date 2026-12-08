import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell, CheckCircle2, ClipboardList, Edit3, Megaphone, Plus, Search, ShieldCheck,
  Trash2, Users, X,
} from 'lucide-react'
import { api, photoUrl } from '../services/api'

const today = () => {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 10)
}
const dateLabel = (value) => value
  ? new Date(String(value).replace(' ', 'T')).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  : 'Date not listed'
const errorText = (error) => error?.message || 'Something went wrong. Please try again.'
const reportStatuses = {
  lost: ['Missing', 'Found', 'Closed'],
  found: ['Looking for owner', 'Found', 'Closed'],
}
const emptyReport = (kind) => ({
  user_id: '', pet_name: '', pet_type: 'Dog', breed: '', gender: 'Unknown', age: '', color: '',
  distinguishing_features: '', last_seen_location: '', date_last_seen: today(), description: '',
  physical_description: '', location_found: '', date_found: today(), additional_notes: '',
  latitude: '', longitude: '', kind,
})

function AdminDialog({ title, children, onClose }) {
  return <div className="admin-dialog-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section className="admin-dialog panel" role="dialog" aria-modal="true" aria-label={title}>
      <div className="admin-dialog-heading"><h2>{title}</h2><button type="button" className="admin-icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      {children}
    </section>
  </div>
}

function UserEditor({ user, onClose, onSaved }) {
  const [values, setValues] = useState({
    fullName: user?.fullName || '', email: user?.email || '', phone: user?.phone || '',
    role: user?.role || 'user', password: '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))
  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = { fullName: values.fullName, email: values.email, phone: values.phone, role: values.role }
      if (!user) body.password = values.password
      await api(`/admin/users${user ? `/${user.id}` : ''}`, {
        method: user ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      })
      onSaved()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  return <AdminDialog title={user ? 'Edit user account' : 'Add user account'} onClose={onClose}>
    <form className="admin-form" onSubmit={submit}>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <label className="field-label">Full name<input required maxLength={120} value={values.fullName} onChange={update('fullName')} /></label>
      <label className="field-label">Email<input required type="email" maxLength={254} value={values.email} onChange={update('email')} /></label>
      <label className="field-label">Phone<input required maxLength={30} value={values.phone} onChange={update('phone')} /></label>
      {!user && <label className="field-label">Temporary password<input required type="password" minLength={8} maxLength={72} value={values.password} onChange={update('password')} /></label>}
      <label className="field-label">Role<select value={values.role} onChange={update('role')}><option value="user">User</option><option value="admin">Administrator</option></select></label>
      <div className="admin-form-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : user ? 'Save user' : 'Create user'}</button></div>
    </form>
  </AdminDialog>
}

function ReportEditor({ kind, report, onClose, onSaved }) {
  const [values, setValues] = useState(() => ({
    ...emptyReport(kind),
    ...(report || {}),
    user_id: report?.user_id || '',
    pet_name: report?.pet_name || '',
    latitude: report?.latitude ?? '',
    longitude: report?.longitude ?? '',
    date_last_seen: String(report?.date_last_seen || today()).slice(0, 10),
    date_found: String(report?.date_found || today()).slice(0, 10),
  }))
  const [owners, setOwners] = useState([])
  const [photo, setPhoto] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api('/admin/users')
      .then(({ users }) => setOwners(users))
      .catch((cause) => setError(errorText(cause)))
  }, [])
  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))
  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    const formData = new FormData()
    Object.entries(values).forEach(([key, value]) => formData.append(key, value))
    if (photo) formData.append('photo', photo)
    try {
      await api(`/admin/reports/${kind}${report ? `/${report.id}` : ''}`, {
        method: report ? 'PUT' : 'POST',
        body: formData,
      })
      onSaved()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }
  const dateKey = kind === 'lost' ? 'date_last_seen' : 'date_found'
  const locationKey = kind === 'lost' ? 'last_seen_location' : 'location_found'
  return <AdminDialog title={`${report ? 'Edit' : 'Add'} ${kind === 'lost' ? 'missing' : 'found'} pet report`} onClose={onClose}>
    <form className="admin-form admin-report-form" onSubmit={submit}>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <label className="field-label">Report owner<select required value={values.user_id} onChange={update('user_id')}><option value="">Select a registered user</option>{owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.fullName} · {owner.email}</option>)}</select></label>
      <div className="admin-form-grid">
        <label className="field-label">Pet name {kind === 'lost' ? '*' : '(optional)'}<input required={kind === 'lost'} maxLength={100} value={values.pet_name} onChange={update('pet_name')} /></label>
        <label className="field-label">Pet type<select value={values.pet_type} onChange={update('pet_type')}><option>Dog</option><option>Cat</option><option>Other</option></select></label>
        <label className="field-label">Breed<input maxLength={100} value={values.breed || ''} onChange={update('breed')} /></label>
        <label className="field-label">Gender<select value={values.gender || 'Unknown'} onChange={update('gender')}><option>Unknown</option><option>Male</option><option>Female</option></select></label>
        {kind === 'lost' && <label className="field-label">Age<input maxLength={40} value={values.age || ''} onChange={update('age')} /></label>}
        <label className="field-label">Color<input required maxLength={100} value={values.color || ''} onChange={update('color')} /></label>
        <label className="field-label">{kind === 'lost' ? 'Last seen location' : 'Location found'}<input required maxLength={255} value={values[locationKey] || ''} onChange={update(locationKey)} /></label>
        <label className="field-label">{kind === 'lost' ? 'Date last seen' : 'Date found'}<input required type="date" max={today()} value={values[dateKey]} onChange={update(dateKey)} /></label>
      </div>
      <label className="field-label">{kind === 'lost' ? 'Distinctive features' : 'Physical description'}<textarea rows={3} value={kind === 'lost' ? values.distinguishing_features || '' : values.physical_description || ''} onChange={update(kind === 'lost' ? 'distinguishing_features' : 'physical_description')} /></label>
      <label className="field-label">{kind === 'lost' ? 'Additional details' : 'Additional notes'}<textarea rows={3} value={kind === 'lost' ? values.description || '' : values.additional_notes || ''} onChange={update(kind === 'lost' ? 'description' : 'additional_notes')} /></label>
      <label className="field-label">Replace photo <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPhoto(event.target.files?.[0] || null)} />{report?.photo && <img className="admin-form-photo" src={photoUrl(report.photo)} alt="Current report" />}</label>
      <div className="admin-form-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || !owners.length}>{busy ? 'Saving…' : report ? 'Save report' : 'Create report'}</button></div>
    </form>
  </AdminDialog>
}

function UserDetails({ userId, onClose }) {
  const [details, setDetails] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api(`/admin/users/${userId}`).then(setDetails).catch((cause) => setError(errorText(cause)))
  }, [userId])
  return <AdminDialog title="User information and reports" onClose={onClose}>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {!details && !error ? <p className="quiet-copy">Loading user information…</p> : details && <>
      <div className="admin-user-details"><strong>{details.user.fullName}</strong><span>{details.user.email}</span><span>{details.user.phone}</span><span>Role: {details.user.role} · Joined {dateLabel(details.user.created_at)}</span></div>
      <h3 className="admin-subheading">Missing reports ({details.lost.filter((report) => report.status !== 'Found').length})</h3>
      <AdminUserReports reports={details.lost.filter((report) => report.status !== 'Found')} />
      <h3 className="admin-subheading">Found reports ({details.found.length})</h3>
      <AdminUserReports reports={details.found} />
    </>}
  </AdminDialog>
}

function AdminUserReports({ reports }) {
  return reports.length
    ? <ul className="admin-user-report-list">{reports.map((report) => <li key={`${report.kind}-${report.id}`}><Link to={`/pet/${report.kind}/${report.id}`} target="_blank" rel="noopener noreferrer">{report.petName || report.petType} · {report.status}</Link><span>{report.location}</span></li>)}
      </ul>
    : <p className="quiet-copy">No reports submitted.</p>
}

export function AdminPage() {
  const [tab, setTab] = useState('overview')
  const [search, setSearch] = useState('')
  const [userRoleFilter, setUserRoleFilter] = useState('')
  const [reportStatusFilter, setReportStatusFilter] = useState('')
  const [payload, setPayload] = useState(null)
  const [users, setUsers] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loadedKey, setLoadedKey] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true
    const endpoints = {
      overview: '/admin/overview',
      users: `/admin/users?search=${encodeURIComponent(query)}&role=${encodeURIComponent(userRoleFilter)}`,
      lost: `/admin/reports/lost?search=${encodeURIComponent(query)}&status=${encodeURIComponent(reportStatusFilter)}`,
      found: `/admin/reports/found?search=${encodeURIComponent(query)}&status=${encodeURIComponent(reportStatusFilter)}`,
      notifications: '/admin/notifications',
    }
    const requestKey = `${tab}:${query}`
    api(endpoints[tab])
      .then((value) => {
        if (active) {
          setPayload(value)
          if (tab === 'users') setUsers(value.users)
          setError('')
          setLoadedKey(requestKey)
        }
      })
      .catch((cause) => {
        if (active) {
          setError(errorText(cause))
          setLoadedKey(requestKey)
        }
      })
    return () => { active = false }
  }, [tab, query, refresh, userRoleFilter, reportStatusFilter])

  const reload = () => {
    setDialog(null)
    setRefresh((value) => value + 1)
  }
  const run = async (key, request, success) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await request()
      setNotice(success)
      setRefresh((value) => value + 1)
      return true
    } catch (cause) {
      setError(errorText(cause))
      return false
    } finally {
      setBusy('')
    }
  }
  const deleteUser = (user) => {
    if (!window.confirm(`Delete ${user.fullName} and all of their reports? This cannot be undone.`)) return
    run(`user-${user.id}`, () => api(`/admin/users/${user.id}`, { method: 'DELETE' }), 'User and their associated records were deleted.')
  }
  const changeStatus = (kind, report, status) => {
    if (status === 'Found' && !window.confirm('Confirm this pet has been found?')) return
    run(`${kind}-${report.id}`, () => api(`/admin/reports/${kind}/${report.id}/status`, {
      method: 'PATCH', body: JSON.stringify({ status }),
    }), 'Report status updated.')
  }
  const deleteReport = (kind, report) => {
    if (!window.confirm('Delete this pet report? This cannot be undone.')) return
    run(`${kind}-${report.id}`, () => api(`/admin/reports/${kind}/${report.id}`, { method: 'DELETE' }), 'Pet report deleted.')
  }
  const deleteNotification = (notification) => {
    if (!window.confirm('Delete this notification?')) return
    run(`notification-${notification.id}`, () => api(`/admin/notifications/${notification.id}`, { method: 'DELETE' }), 'Notification deleted.')
  }
  const publishAnnouncement = async (event) => {
    event.preventDefault()
    const published = await run('announcement', () => api('/admin/notifications/announcements', {
      method: 'POST', body: JSON.stringify({ message: announcement }),
    }), 'Announcement published to all registered users.')
    if (published) setAnnouncement('')
  }

  const tabs = [
    { id: 'overview', label: 'Overview', icon: <ClipboardList size={17} /> },
    { id: 'users', label: 'Users', icon: <Users size={17} /> },
    { id: 'lost', label: 'Missing pets', icon: <Search size={17} /> },
    { id: 'found', label: 'Found pets', icon: <CheckCircle2 size={17} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={17} /> },
  ]
  const hasSearch = ['users', 'lost', 'found'].includes(tab)
  const loading = loadedKey !== `${tab}:${query}`
  return <section className="page-section admin-page">
    <div className="admin-page-heading">
      <div><span className="eyebrow">LostPet Link operations</span><h1>Admin dashboard</h1><p>Manage members, reports, and community updates.</p></div>
      <span className="admin-secure-label"><ShieldCheck size={16} /> Administrator access</span>
    </div>
    <nav className="admin-tabs" aria-label="Admin dashboard sections">
      {tabs.map((item) => <button key={item.id} type="button" className={tab === item.id ? 'admin-tab active' : 'admin-tab'} onClick={() => { setTab(item.id); setSearch(''); setUserRoleFilter(''); setReportStatusFilter(''); setNotice('') }}>{item.icon}{item.label}</button>)}
    </nav>
    {notice && <p className="admin-success" role="status">{notice}</p>}
    {error && <p className="admin-error" role="alert">{error}</p>}
    {hasSearch && <div className="admin-toolbar">
      <label className="admin-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${tab === 'users' ? 'users' : 'reports'}…`} aria-label="Search current records" /></label>
      {tab === 'users'
        ? <><select className="admin-status-select" aria-label="Filter users by role" value={userRoleFilter} onChange={(event) => setUserRoleFilter(event.target.value)}><option value="">All roles</option><option value="user">Users</option><option value="admin">Administrators</option></select><button className="button button-primary" type="button" onClick={() => setDialog({ type: 'user' })}><Plus size={16} /> Add user</button></>
        : <><select className="admin-status-select" aria-label="Filter reports by status" value={reportStatusFilter} onChange={(event) => setReportStatusFilter(event.target.value)}><option value="">All statuses</option>{reportStatuses[tab].map((status) => <option key={status}>{status}</option>)}</select><button className="button button-primary" type="button" onClick={() => setDialog({ type: 'report', kind: tab })}><Plus size={16} /> Add report</button></>}
    </div>}
    {loading ? <p className="admin-loading">Loading {tab}…</p> : <>
      {tab === 'overview' && <OverviewPanel data={payload} onTab={setTab} />}
      {tab === 'users' && <UsersPanel users={users} onEdit={(user) => setDialog({ type: 'user', user })} onView={(user) => setDialog({ type: 'user-details', user })} onDelete={deleteUser} busy={busy} />}
      {(tab === 'lost' || tab === 'found') && <ReportsPanel kind={tab} reports={payload?.reports || []} onEdit={(report) => setDialog({ type: 'report', kind: report.kind, report })} onStatus={changeStatus} onDelete={deleteReport} busy={busy} />}
      {tab === 'notifications' && <NotificationsPanel notifications={payload?.notifications || []} announcement={announcement} setAnnouncement={setAnnouncement} publish={publishAnnouncement} onDelete={deleteNotification} busy={busy} />}
    </>}
    {dialog?.type === 'user' && <UserEditor user={dialog.user} onClose={() => setDialog(null)} onSaved={reload} />}
    {dialog?.type === 'report' && <ReportEditor kind={dialog.kind} report={dialog.report} onClose={() => setDialog(null)} onSaved={reload} />}
    {dialog?.type === 'user-details' && <UserDetails userId={dialog.user.id} onClose={() => setDialog(null)} />}
  </section>
}

function OverviewPanel({ data, onTab }) {
  const stats = [
    ['Total Registered Users', data?.counts?.users, <Users size={19} />],
    ['Total Missing Pets', data?.counts?.lost, <Search size={19} />],
    ['Total Found Reports', data?.counts?.found, <CheckCircle2 size={19} />],
    ['Missing Pets Marked Found', data?.counts?.foundLost, <ShieldCheck size={19} />],
    ['Total Notifications', data?.counts?.notifications, <Bell size={19} />],
  ]
  return <div className="admin-overview">
    <div className="admin-stat-grid">{stats.map(([label, count, icon]) => <article className="admin-stat-card panel" key={label}><span>{icon}</span><div><strong>{count ?? '—'}</strong><small>{label}</small></div></article>)}</div>
    <div className="admin-overview-grid">
      <section className="panel admin-content-panel"><div className="admin-panel-heading"><div><span className="eyebrow">Latest submissions</span><h2>Recent pet reports</h2></div><button className="text-button" type="button" onClick={() => onTab('lost')}>Manage reports</button></div>
        {data?.latestReports?.length ? <div className="admin-latest-list">{data.latestReports.map((report) => {
          const isFound = report.kind === 'found' || report.status === 'Found'
          return <Link key={`${report.kind}-${report.id}`} to={`/pet/${report.kind}/${report.id}`} className="admin-latest-item"><span className="admin-report-image">{report.photo && <img src={photoUrl(report.photo)} alt="" />}</span><span><strong>{report.petName || report.petType}</strong><small>{isFound ? 'Found' : 'Missing'} · {report.location} · {dateLabel(report.created_at)}</small></span><span className={`status-pill ${isFound ? 'status-found' : 'status-lost'}`}>{report.status}</span></Link>
        })}</div> : <p className="quiet-copy">No reports have been submitted yet.</p>}
      </section>
      <section className="panel admin-content-panel"><div className="admin-panel-heading"><div><span className="eyebrow">Recent activity</span><h2>Community activity</h2></div><button className="text-button" type="button" onClick={() => onTab('notifications')}>Notifications</button></div>
        {data?.activities?.length ? <ul className="admin-activity-list">{data.activities.map((activity) => <li key={activity.id}><span className="admin-activity-dot"><Megaphone size={14} /></span><span><strong>{activity.full_name}</strong><small>{activity.message}</small><small>{dateLabel(activity.created_at)}</small></span></li>)}</ul> : <p className="quiet-copy">No recent activity.</p>}
      </section>
    </div>
  </div>
}

function UsersPanel({ users, onEdit, onView, onDelete, busy }) {
  return users.length ? <div className="admin-table-wrap panel"><table className="admin-table"><thead><tr><th>User</th><th>Contact</th><th>Reports</th><th>Role</th><th>Joined</th><th>Actions</th></tr></thead><tbody>
    {users.map((user) => <tr key={user.id}><td><strong>{user.fullName}</strong><small>#{user.id}</small></td><td>{user.email}<small>{user.phone}</small></td><td>{Number(user.lostReports) + Number(user.foundReports)}<small>{user.lostReports} missing · {user.foundReports} found</small></td><td><span className="admin-role-pill">{user.role}</span></td><td>{dateLabel(user.created_at)}</td><td><div className="admin-row-actions"><button type="button" onClick={() => onView(user)}>Details</button><button type="button" onClick={() => onEdit(user)} aria-label={`Edit ${user.fullName}`}><Edit3 size={15} /></button><button type="button" className="danger" disabled={busy === `user-${user.id}`} onClick={() => onDelete(user)} aria-label={`Delete ${user.fullName}`}><Trash2 size={15} /></button></div></td></tr>)}
  </tbody></table></div> : <EmptyAdminState message="No users match your search." />
}

function ReportsPanel({ kind, reports, onEdit, onStatus, onDelete, busy }) {
  return reports.length ? <div className="admin-table-wrap panel"><table className="admin-table"><thead><tr><th>Pet report</th><th>Owner</th><th>Location and date</th><th>Status</th><th>Actions</th></tr></thead><tbody>
    {reports.map((report) => <tr key={`${report.kind}-${report.id}`}><td><div className="admin-report-cell"><span className="admin-report-image">{report.photo && <img src={photoUrl(report.photo)} alt="" />}</span><span><strong>{report.petName || report.petType}</strong><small>{report.petType}{report.breed ? ` · ${report.breed}` : ''} · #{report.id}</small></span></div></td><td>{report.reporter}<small>{report.contactEmail}</small></td><td>{report.location}<small>{dateLabel(report.date)}</small></td><td><select className="admin-status-select" value={report.status} disabled={busy === `${report.kind}-${report.id}`} onChange={(event) => onStatus(report.kind, report, event.target.value)}>{reportStatuses[report.kind].map((status) => <option key={status}>{status}</option>)}</select></td><td><div className="admin-row-actions"><Link to={`/pet/${report.kind}/${report.id}`} target="_blank" rel="noopener noreferrer" aria-label="View report details">View</Link><button type="button" onClick={() => onEdit(report)} aria-label="Edit report"><Edit3 size={15} /></button><button type="button" className="danger" disabled={busy === `${report.kind}-${report.id}`} onClick={() => onDelete(report.kind, report)} aria-label="Delete report"><Trash2 size={15} /></button></div></td></tr>)}
  </tbody></table></div> : <EmptyAdminState message={`No ${kind === 'lost' ? 'missing' : 'found'} pet reports match your search.`} />
}

function NotificationsPanel({ notifications, announcement, setAnnouncement, publish, onDelete, busy }) {
  return <div className="admin-notifications">
    <form className="panel admin-announcement" onSubmit={publish}><span className="admin-announcement-icon"><Megaphone size={20} /></span><div><h2>Publish an announcement</h2><p>Send an in-app notification to every registered user.</p><textarea required maxLength={500} rows={3} value={announcement} onChange={(event) => setAnnouncement(event.target.value)} placeholder="Write a community announcement…" /></div><button className="button button-primary" disabled={busy === 'announcement'}>{busy === 'announcement' ? 'Publishing…' : 'Publish to all'}</button></form>
    <section className="panel admin-content-panel"><div className="admin-panel-heading"><div><span className="eyebrow">Moderation</span><h2>Recent notifications</h2></div><span className="admin-count-label">{notifications.length} shown</span></div>
      {notifications.length ? <div className="admin-notification-list">{notifications.map((item) => <article className="admin-notification" key={item.id}><span className="admin-notification-icon"><Bell size={16} /></span><div><strong>{item.type.replaceAll('_', ' ')}</strong><p>{item.message}</p><small>To {item.recipient_name} · {item.recipient_email} · {dateLabel(item.created_at)}{item.is_read ? ' · Read' : ' · Unread'}</small></div><button type="button" className="admin-icon-button danger" disabled={busy === `notification-${item.id}`} onClick={() => onDelete(item)} aria-label="Delete notification"><Trash2 size={16} /></button></article>)}</div> : <p className="quiet-copy">No notifications to display.</p>}
    </section>
  </div>
}

function EmptyAdminState({ message }) {
  return <div className="panel admin-empty"><Search size={22} /><p>{message}</p></div>
}

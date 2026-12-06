import { useEffect, useState } from 'react'

const TOKEN_KEY = 'warehouse_token'
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = t => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

function formatError(data, fallback) {
  const detail = data && data.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail.map(d => {
      const field = (d.loc || []).filter(p => p !== 'body').join(' ')
      return field ? `${field}: ${d.msg}` : d.msg
    }).join('; ')
  }
  return fallback
}

export async function api(path, opts = {}) {
  const token = getToken()
  const res = await fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !path.includes('/api/auth/login')) {
    setToken(null)
    window.dispatchEvent(new Event('auth-expired'))
  }
  if (!res.ok) throw new Error(formatError(data, 'Request failed'))
  return data
}

export async function exportCsv(path, filename) {
  const token = getToken()
  const res = await fetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(formatError(data, 'Export failed'))
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
export const money = n => 'PKR ' + Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 })
export const label = s => String(s || '').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase())
export function StockBar({ quantity, reorder }) {
  const pct = reorder > 0 ? Math.min(100, Math.round(quantity / (reorder * 2) * 100)) : (quantity > 0 ? 100 : 0)
  const color = quantity <= reorder ? 'bg-red-500' : quantity <= reorder * 1.5 ? 'bg-orange-500' : 'bg-slate-700'
  return <span className="block w-28 h-1.5 bg-zinc-200 rounded-sm overflow-hidden mt-1.5">
    <span className={`block h-1.5 ${color}`} style={{ width: `${pct}%` }} />
  </span>
}

const BADGE = {
  available: 'bg-emerald-50 text-emerald-700 border-emerald-300', paid: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  checked_in: 'bg-emerald-50 text-emerald-700 border-emerald-300', in: 'bg-emerald-600 text-white border-emerald-600',
  confirmed: 'bg-slate-100 text-slate-700 border-slate-300', occupied: 'bg-orange-50 text-orange-700 border-orange-300',
  pending: 'bg-orange-50 text-orange-700 border-orange-300', maintenance: 'bg-red-50 text-red-700 border-red-300',
  cancelled: 'bg-red-50 text-red-700 border-red-300', out: 'bg-orange-600 text-white border-orange-600',
  checked_out: 'bg-zinc-100 text-zinc-600 border-zinc-300',
}
export const Badge = ({ value }) => (
  <span className={`inline-block px-1.5 py-0.5 rounded-sm border font-mono text-[11px] font-bold uppercase tracking-wide ${BADGE[value] || 'bg-zinc-100 text-zinc-600 border-zinc-300'}`}>{label(value)}</span>
)

export function Stat({ title, value, sub }) {
  return <div className="bg-white px-4 py-3.5">
    <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
      <span className="w-2 h-2 bg-orange-600 shrink-0" />{title}
    </p>
    <p className="font-mono text-[26px] leading-tight font-semibold text-slate-900 mt-1 tabular-nums">{value}</p>
    {sub && <p className="text-xs text-zinc-500 mt-0.5 font-mono">{sub}</p>}
  </div>
}

export function BarChart({ title, data }) {
  const max = Math.max(1, ...(data || []).map(d => d.value))
  return <div className="bg-white border border-zinc-300 rounded-md p-4">
    <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-800 mb-4">{title}</h3>
    <div className="space-y-3">
      {(data || []).map(d => <div key={d.label} className="flex items-center gap-3 text-sm">
        <span className="w-32 shrink-0 text-zinc-600 truncate text-[13px]">{label(d.label)}</span>
        <div className="flex-1 h-4 bg-zinc-100 rounded-sm"><div className="h-4 bg-orange-500 rounded-sm" style={{ width: `${Math.max(4, d.value / max * 100)}%` }} /></div>
        <span className="w-14 text-right font-mono font-semibold tabular-nums">{Number(d.value).toLocaleString()}</span>
      </div>)}
      {(!data || data.length === 0) && <p className="text-sm text-zinc-500">No data yet.</p>}
    </div>
  </div>
}

export function Table({ columns, rows, empty = 'No records found.' }) {
  return <div className="overflow-x-auto bg-white border border-zinc-300 rounded-md">
    <table className="w-full text-[13px]">
      <thead><tr className="bg-slate-800 text-left text-zinc-200 text-[11px] uppercase tracking-[0.12em]">
        {columns.map(c => <th key={c.key} className="px-3 py-2.5 font-bold whitespace-nowrap">{c.title}</th>)}
      </tr></thead>
      <tbody>
        {rows.map((r, i) => <tr key={r.id ?? i} className="border-t border-zinc-200 odd:bg-white even:bg-zinc-50 hover:bg-orange-50/70">
          {columns.map(c => <td key={c.key} className="px-3 py-2 text-zinc-800 align-top">{c.render ? c.render(r) : (r[c.key] ?? '-')}</td>)}
        </tr>)}
        {rows.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-zinc-500 font-mono text-xs uppercase tracking-wide">{empty}</td></tr>}
      </tbody>
    </table>
  </div>
}

const inputCls = 'w-full border border-zinc-400 rounded-sm px-2.5 py-1.5 text-[13px] bg-white text-slate-900 placeholder:text-zinc-400'
const btnCls = 'px-3.5 py-1.5 rounded-sm text-[13px] font-semibold uppercase tracking-wide transition-colors'

export function CrudPage({ title, subtitle, endpoint, fields, columns, searchPlaceholder = 'Search...',
                           filter, allowEdit = true, onChanged, addLabel,
                           paginated = false, exportPath, exportFilename = 'export.csv', sortOptions }) {
  const [rows, setRows] = useState([]); const [search, setSearch] = useState('')
  const [filterVal, setFilterVal] = useState(''); const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null); const [form, setForm] = useState({})
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState(''); const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false); const [exporting, setExporting] = useState(false)
  const [page, setPage] = useState(1); const [total, setTotal] = useState(0)
  const pageSize = 10
  const [sort, setSort] = useState(sortOptions && sortOptions.length ? sortOptions[0].value : '')
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  function showNotice(message) {
    setNotice(message)
    setTimeout(() => setNotice(''), 3500)
  }

  async function load() {
    setLoading(true)
    const q = new URLSearchParams(); if (search) q.set('search', search)
    if (filter && filterVal) q.set(filter.param, filterVal)
    if (paginated) {
      q.set('page', page); q.set('page_size', pageSize)
      if (sort) { const [by, dir] = sort.split(':'); q.set('sort_by', by); q.set('sort_dir', dir || 'asc') }
    }
    try {
      const data = await api(`${endpoint}?${q}`)
      if (Array.isArray(data)) { setRows(data); setTotal(data.length) }
      else { setRows(data.items || []); setTotal(data.total || 0) }
      setError('')
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [search, filterVal, page, sort])

  function openAdd() {
    const init = {}; fields.forEach(f => init[f.key] = f.default ?? '')
    setForm(init); setEditing(null); setShowForm(true); setError(''); setFieldErrors({})
  }
  function openEdit(row) {
    const init = {}; fields.forEach(f => init[f.key] = row[f.key] ?? f.default ?? '')
    setForm(init); setEditing(row); setShowForm(true); setError(''); setFieldErrors({})
  }
  function validateForm() {
    const errors = {}
    fields.forEach(f => {
      const value = form[f.key]
      if (f.required && (value === '' || value == null)) errors[f.key] = `${f.label} is required`
      else if (f.type === 'email' && value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) errors[f.key] = 'Enter a valid email address'
      else if (f.type === 'number' && value !== '' && value != null) {
        if (Number.isNaN(Number(value))) errors[f.key] = `${f.label} must be a number`
        else if (f.min != null && Number(value) < f.min) errors[f.key] = `${f.label} must be at least ${f.min}`
      }
    })
    const dateFields = fields.filter(f => f.type === 'date')
    if (dateFields.length >= 2 && form[dateFields[0].key] && form[dateFields[1].key]
        && form[dateFields[1].key] <= form[dateFields[0].key]) {
      errors[dateFields[1].key] = `${dateFields[1].label} must be after ${dateFields[0].label}`
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }
  async function submit(e) {
    e.preventDefault(); setError('')
    if (!validateForm()) { setError('Please fix the highlighted fields.'); return }
    const payload = {}
    fields.forEach(f => { payload[f.key] = (f.type === 'number' || f.numeric) ? (form[f.key] === '' || form[f.key] == null ? (f.numeric && !f.required ? null : 0) : Number(form[f.key])) : form[f.key] })
    setSaving(true)
    try {
      if (editing) await api(`${endpoint}/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      else await api(endpoint, { method: 'POST', body: JSON.stringify(payload) })
      setShowForm(false); await load(); onChanged && onChanged()
      showNotice(editing ? 'Record updated successfully.' : 'Record created successfully.')
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }
  async function remove(row) {
    if (!confirm('Delete this record? This cannot be undone.')) return
    try {
      await api(`${endpoint}/${row.id}`, { method: 'DELETE' })
      if (paginated && rows.length === 1 && page > 1) setPage(page - 1); else await load()
      onChanged && onChanged(); showNotice('Record deleted.')
    } catch (e) { setError(e.message) }
  }
  async function handleExport() {
    setExporting(true); setError('')
    try {
      const q = new URLSearchParams(); if (search) q.set('search', search)
      if (filter && filterVal) q.set(filter.param, filterVal)
      await exportCsv(`${exportPath}${q.toString() ? `?${q}` : ''}`, exportFilename)
      showNotice('CSV exported successfully.')
    } catch (e) { setError(e.message) } finally { setExporting(false) }
  }
  const cols = [...columns, { key: '_actions', title: 'Actions', render: r => <span className="flex gap-2">
    {allowEdit && <button onClick={() => openEdit(r)} className="text-orange-700 font-semibold hover:underline">Edit</button>}
    <button onClick={() => remove(r)} className="text-red-600 font-medium hover:underline">Delete</button></span> }]

  return <div>
    <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
      <div><h2 className="text-lg font-bold uppercase tracking-wide text-slate-900 flex items-center gap-2.5"><span className="w-2.5 h-5 bg-orange-600 inline-block" />{title}</h2><p className="text-[13px] text-zinc-500 mt-1 max-w-3xl">{subtitle}</p></div>
      <div className="flex gap-2">
        {exportPath && <button onClick={handleExport} disabled={exporting}
          className={`${btnCls} border border-zinc-400 bg-white text-slate-700 hover:bg-zinc-100 disabled:opacity-60`}>
          {exporting ? 'Exporting...' : 'Export CSV'}</button>}
        <button onClick={openAdd} className={`${btnCls} bg-orange-600 text-white hover:bg-orange-700`}>{addLabel || `Add ${title.replace(/s$/, '')}`}</button>
      </div>
    </div>
    {notice && <div className="mb-3 bg-emerald-50 border-l-4 border-emerald-600 text-emerald-800 text-[13px] font-medium rounded-sm px-3 py-2.5">{notice}</div>}
    <div className="flex flex-wrap gap-2 mb-3 items-center">
      <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder={searchPlaceholder} className={`${inputCls} max-w-xs`} />
      {filter && <select value={filterVal} onChange={e => { setFilterVal(e.target.value); setPage(1) }} className={`${inputCls} max-w-[200px]`}>
        <option value="">{filter.allLabel}</option>
        {filter.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>}
      {paginated && sortOptions && <select value={sort} onChange={e => { setSort(e.target.value); setPage(1) }}
        className={`${inputCls} max-w-[220px]`} aria-label="Sort by">
        {sortOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>}
      <span className="text-xs text-zinc-500 self-center font-mono uppercase tracking-wide">{total} record{total !== 1 ? 's' : ''}</span>
    </div>
    {error && !showForm && <div className="mb-3 bg-red-50 border-l-4 border-red-600 text-red-700 text-[13px] rounded-sm px-3 py-2.5">{error}</div>}
    {showForm && <form onSubmit={submit} noValidate className="mb-3 bg-white border border-zinc-300 border-l-4 border-l-orange-600 rounded-md p-4">
      <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-800 mb-3">{editing ? 'Edit record' : 'New record'}</h3>
      {error && <div className="mb-3 bg-red-50 border-l-4 border-red-600 text-red-700 text-[13px] rounded-sm px-3 py-2">{error}</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {fields.map(f => <label key={f.key} className="text-sm">
          <span className="block text-zinc-600 mb-1 text-[11px] font-bold uppercase tracking-wide">{f.label}{f.required ? ' *' : ''}</span>
          {f.type === 'select'
            ? <select value={form[f.key] ?? ''} onChange={e => setForm({ ...form, [f.key]: e.target.value })}
                className={`${inputCls} ${fieldErrors[f.key] ? 'border-red-400' : ''}`}>
                <option value="">Select...</option>
                {(f.options || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            : <input type={f.type || 'text'} step={f.step} min={f.min}
                value={form[f.key] ?? ''} onChange={e => setForm({ ...form, [f.key]: e.target.value })}
                className={`${inputCls} ${fieldErrors[f.key] ? 'border-red-400' : ''}`} />}
          {fieldErrors[f.key] && <span className="block text-xs text-red-600 mt-1">{fieldErrors[f.key]}</span>}
        </label>)}
      </div>
      <div className="flex gap-2 mt-4">
        <button type="submit" disabled={saving} className={`${btnCls} bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-60`}>
          {saving ? 'Saving...' : (editing ? 'Save changes' : 'Create')}</button>
        <button type="button" onClick={() => setShowForm(false)} className={`${btnCls} border border-zinc-400 text-slate-700 hover:bg-zinc-100`}>Cancel</button>
      </div>
    </form>}
    {loading ? <p className="text-xs text-zinc-500 font-mono uppercase tracking-wide">Loading...</p>
      : <Table columns={cols} rows={rows} empty={search || filterVal ? 'No records match your search.' : 'No records yet. Use the button above to add the first one.'} />}
    {paginated && !loading && <div className="flex items-center justify-between mt-3">
      <span className="text-xs text-zinc-500 font-mono uppercase tracking-wide">Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
          className={`${btnCls} border border-zinc-400 bg-white text-slate-700 hover:bg-zinc-100 disabled:opacity-50`}>Previous</button>
        <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
          className={`${btnCls} border border-zinc-400 bg-white text-slate-700 hover:bg-zinc-100 disabled:opacity-50`}>Next</button>
      </div>
    </div>}
  </div>
}

export function LoginPage({ title, subtitle, onLogin }) {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault(); setError('')
    if (!username.trim() || !password) { setError('Username and password are required.'); return }
    setLoading(true)
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      })
      setToken(data.access_token)
      onLogin(data.user)
    } catch (err) { setError(err.message) } finally { setLoading(false) }
  }

  return <div className="min-h-screen bg-slate-900 border-t-8 border-orange-600 flex items-center justify-center px-4 py-10">
    <div className="w-full max-w-md">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-11 h-11 rounded-sm bg-orange-600 text-white flex items-center justify-center font-mono font-bold text-xl">{title[0]}</div>
        <div>
          <p className="font-bold uppercase tracking-wide text-white leading-tight">{title}</p>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-orange-400">{subtitle}</p>
        </div>
        <span className="ml-auto font-mono text-[11px] text-zinc-500 uppercase tracking-widest hidden sm:block">WH-01</span>
      </div>
      <div className="bg-white rounded-md overflow-hidden shadow-2xl">
        <div className="h-1.5 bg-orange-600" />
        <div className="p-6">
          <h2 className="text-base font-bold uppercase tracking-wide text-slate-900">Operator sign in</h2>
          <p className="text-[13px] text-zinc-500 mt-1 mb-5">Enter your credentials to access stock control.</p>
          {error && <div className="mb-4 bg-red-50 border-l-4 border-red-600 text-red-700 text-[13px] rounded-sm px-3 py-2">{error}</div>}
          <form onSubmit={submit} noValidate className="space-y-4">
            <label className="block">
              <span className="block text-[11px] font-bold uppercase tracking-wide text-zinc-600 mb-1">Username</span>
              <input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" className={`${inputCls} font-mono`} />
            </label>
            <label className="block">
              <span className="block text-[11px] font-bold uppercase tracking-wide text-zinc-600 mb-1">Password</span>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" className={`${inputCls} font-mono`} />
            </label>
            <button type="submit" disabled={loading}
              className="w-full px-4 py-2.5 rounded-sm text-[13px] font-bold uppercase tracking-widest bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-60 transition-colors">
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
          <p className="font-mono text-[11px] text-zinc-400 mt-5 uppercase tracking-wide">Default login: admin / admin123</p>
        </div>
      </div>
      <p className="font-mono text-[11px] text-zinc-500 mt-4 uppercase tracking-widest text-center">Local system &middot; SQLite</p>
    </div>
  </div>
}

export function Shell({ title, subtitle, nav, view, setView, user, onLogout, children }) {
  return <div className="min-h-screen flex bg-zinc-100">
    <aside className="w-60 shrink-0 bg-slate-900 text-zinc-300 hidden md:flex flex-col">
      <div className="px-4 py-4 border-b border-white/10 flex items-center gap-3">
        <div className="w-10 h-10 rounded-sm bg-orange-600 text-white flex items-center justify-center font-mono font-bold text-lg shrink-0">{title[0]}</div>
        <div className="min-w-0">
          <p className="font-bold uppercase tracking-wide text-white text-sm leading-tight truncate">{title}</p>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-orange-400">{subtitle}</p>
        </div>
      </div>
      <p className="px-4 pt-4 pb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">Operations</p>
      <nav className="px-2 space-y-0.5">
        {nav.map((n, i) => <button key={n.key} onClick={() => setView(n.key)}
          className={`w-full text-left px-3 py-2 rounded-sm text-[13px] font-medium flex items-center gap-2.5 transition-colors ${view === n.key ? 'bg-orange-600 text-white font-semibold' : 'text-zinc-400 hover:bg-white/5 hover:text-white'}`}>
          <span className={`font-mono text-[10px] ${view === n.key ? 'text-orange-200' : 'text-zinc-600'}`}>{String(i + 1).padStart(2, '0')}</span>{n.label}
        </button>)}
      </nav>
      <div className="mt-auto px-4 py-4 border-t border-white/10">
        <p className="font-mono text-sm text-white">{user ? user.username : ''}</p>
        <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500 mb-3">Operator &middot; local SQLite</p>
        <button onClick={onLogout} className="w-full px-3 py-1.5 rounded-sm text-[12px] font-bold uppercase tracking-widest border border-zinc-600 text-zinc-200 hover:border-orange-500 hover:text-orange-400 transition-colors">Logout</button>
      </div>
    </aside>
    <div className="flex-1 min-w-0">
      <header className="bg-white border-b border-zinc-300 px-4 md:px-6 py-2.5 flex items-center gap-3 overflow-x-auto">
        <span className="font-bold uppercase tracking-wide text-sm md:hidden">{title}</span>
        <div className="flex gap-1.5 md:hidden">
          {nav.map(n => <button key={n.key} onClick={() => setView(n.key)}
            className={`px-2.5 py-1 rounded-sm text-[13px] whitespace-nowrap font-medium ${view === n.key ? 'bg-orange-600 text-white' : 'bg-zinc-100 text-zinc-600'}`}>{n.label}</button>)}
        </div>
        <span className="hidden md:flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-500">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
          Warehouse / <span className="text-slate-900 font-bold">{nav.find(n => n.key === view)?.label}</span>
        </span>
        <span className="hidden md:block ml-auto font-mono text-[11px] uppercase tracking-widest text-zinc-400">{new Date().toISOString().slice(0, 10)}</span>
        <button onClick={onLogout} className="ml-auto md:hidden px-2.5 py-1 rounded-sm text-[13px] border border-zinc-400 whitespace-nowrap">Logout</button>
      </header>
      <main className="p-4 md:p-6 max-w-[1280px] mx-auto">{children}</main>
    </div>
  </div>
}


function Dashboard({ go }) {
  const [d, setD] = useState(null); const [err, setErr] = useState('')
  useEffect(() => { api('/api/dashboard').then(setD).catch(e => setErr(e.message)) }, [])
  if (err) return <p className="text-red-600 text-sm">Could not load dashboard: {err}. Is the backend running on port 8000?</p>
  if (!d) return <p className="text-xs text-zinc-500 font-mono uppercase tracking-wide">Loading dashboard...</p>
  return <div>
    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div>
        <h2 className="text-lg font-bold uppercase tracking-wide text-slate-900 flex items-center gap-2.5"><span className="w-2.5 h-5 bg-orange-600 inline-block" />Dashboard</h2>
        <p className="text-[13px] text-zinc-500 mt-1">Stock levels, value and movement at a glance.</p>
      </div>
      <button onClick={() => go('transactions')} className="px-3.5 py-1.5 rounded-sm text-[13px] font-semibold uppercase tracking-wide bg-orange-600 text-white hover:bg-orange-700 transition-colors">Stock In / Out</button>
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-300 border border-zinc-300 rounded-md overflow-hidden mb-4">
      <Stat title="Products" value={d.total_products} sub={`${d.total_suppliers} suppliers`} />
      <Stat title="Units in Stock" value={Number(d.total_units).toLocaleString()} sub={`${d.total_transactions} transactions`} />
      <Stat title="Inventory Value" value={money(d.inventory_value)} sub="at cost price" />
      <Stat title="Low Stock Alerts" value={d.low_stock_count} sub={`+${d.stock_in_today} in / -${d.stock_out_today} out today`} />
    </div>
    <div className="grid lg:grid-cols-5 gap-4 mb-4 items-start">
      <div className="lg:col-span-3 space-y-4">
        <BarChart title="Units in Stock by Category" data={d.stock_by_category} />
        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-800 mb-2">Recent Stock Movement</h3>
          <Table rows={d.recent_transactions} columns={[
            { key: 'product_name', title: 'Product', render: r => <span className="font-medium text-slate-900">{r.product_name}<span className="block font-mono text-[11px] text-zinc-400">{r.sku}</span></span> },
            { key: 'type', title: 'Type', render: r => <Badge value={r.type} /> },
            { key: 'quantity', title: 'Qty', render: r => <span className={`font-mono font-bold tabular-nums ${r.type === 'in' ? 'text-emerald-700' : 'text-orange-700'}`}>{r.type === 'in' ? '+' : '-'}{Number(r.quantity).toLocaleString()}</span> },
            { key: 'created_at', title: 'Date', render: r => <span className="font-mono text-xs">{r.created_at}</span> }]} />
        </div>
      </div>
      <div className="lg:col-span-2 bg-white border border-zinc-300 border-t-4 border-t-orange-600 rounded-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200">
          <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-900">
            Low stock alerts <span className="ml-1 font-mono text-orange-700">[{d.low_stock_count}]</span>
          </h3>
          <button onClick={() => go('lowstock')} className="text-[12px] font-bold uppercase tracking-wide text-orange-700 hover:underline">View all</button>
        </div>
        {d.low_stock.length === 0
          ? <p className="px-4 py-6 text-[13px] text-zinc-500">All products are above their reorder level.</p>
          : <ul className="divide-y divide-zinc-100">
              {d.low_stock.slice(0, 7).map(p => <li key={p.id} className="px-4 py-2.5 hover:bg-orange-50/60">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-medium text-slate-900 truncate">{p.name}</span>
                  <span className="font-mono text-[13px] font-bold text-red-600 tabular-nums whitespace-nowrap">{p.quantity} {p.unit}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] text-zinc-400">{p.sku} &middot; reorder at {p.reorder_level}</span>
                  <StockBar quantity={p.quantity} reorder={p.reorder_level} />
                </div>
              </li>)}
            </ul>}
      </div>
    </div>
  </div>
}

function LowStock() {
  const [rows, setRows] = useState([]); const [err, setErr] = useState('')
  useEffect(() => { api('/api/products/low-stock').then(setRows).catch(e => setErr(e.message)) }, [])
  return <div>
    <h2 className="text-lg font-bold uppercase tracking-wide text-slate-900 flex items-center gap-2.5 mb-1"><span className="w-2.5 h-5 bg-orange-600 inline-block" />Low Stock Alerts</h2>
    <p className="text-[13px] text-zinc-500 mb-3">Products at or below their reorder level. Record a stock-in transaction when new supply arrives.</p>
    {err && <p className="text-red-600 text-sm mb-3">{err}</p>}
    <Table rows={rows} empty="All products are above their reorder level." columns={[
      { key: 'sku', title: 'SKU', render: r => <span className="font-mono text-xs font-semibold">{r.sku}</span> },
      { key: 'name', title: 'Product', render: r => <span className="font-medium text-slate-900">{r.name}</span> },
      { key: 'category', title: 'Category' },
      { key: 'supplier_name', title: 'Supplier' },
      { key: 'quantity', title: 'In Stock', render: r => <span><span className="font-mono font-bold text-red-600 tabular-nums">{r.quantity} {r.unit}</span><StockBar quantity={r.quantity} reorder={r.reorder_level} /></span> },
      { key: 'reorder_level', title: 'Reorder Level', render: r => <span className="font-mono tabular-nums">{r.reorder_level}</span> },
      { key: 'cost_price', title: 'Cost', render: r => <span className="font-mono tabular-nums">{money(r.cost_price)}</span> }]} />
  </div>
}

export default function App() {
  const [view, setView] = useState('dashboard')
  const [user, setUser] = useState(null)
  const [authChecked, setAuthChecked] = useState(false)
  useEffect(() => {
    if (!getToken()) { setAuthChecked(true); return }
    api('/api/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setAuthChecked(true))
  }, [])
  useEffect(() => {
    const onExpired = () => setUser(null)
    window.addEventListener('auth-expired', onExpired)
    return () => window.removeEventListener('auth-expired', onExpired)
  }, [])
  const logout = () => { setToken(null); setUser(null); setView('dashboard') }
  const [suppliers, setSuppliers] = useState([]); const [products, setProducts] = useState([])
  const loadOptions = () => {
    api('/api/suppliers').then(setSuppliers).catch(() => {})
    api('/api/products?page=1&page_size=100').then(d => setProducts(d.items || [])).catch(() => {})
  }
  useEffect(() => { if (user) loadOptions() }, [user])
  const nav = [{ key: 'dashboard', label: 'Dashboard' }, { key: 'products', label: 'Products' },
    { key: 'transactions', label: 'Stock In / Out' }, { key: 'suppliers', label: 'Suppliers' },
    { key: 'lowstock', label: 'Low Stock Alerts' }]
  const categories = [...new Set(products.map(p => p.category).filter(Boolean))]
  if (!authChecked) return <p className="text-xs text-zinc-500 font-mono uppercase tracking-wide p-6">Loading...</p>
  if (!user) return <LoginPage title="Warehouse Manager" subtitle="Inventory System" onLogin={setUser} />
  return <Shell title="Warehouse Manager" subtitle="Inventory System" nav={nav} view={view} setView={setView} user={user} onLogout={logout}>
    {view === 'dashboard' && <Dashboard go={setView} />}
    {view === 'products' && <CrudPage title="Products" subtitle="Product catalogue with live stock quantities. Use Stock In / Out to move inventory."
      endpoint="/api/products" searchPlaceholder="Search name, SKU or category..." onChanged={loadOptions}
      paginated exportPath="/api/products/export.csv" exportFilename="products.csv"
      sortOptions={[
        { value: 'name:asc', label: 'Sort: Name (A-Z)' },
        { value: 'quantity:asc', label: 'Sort: Stock (low to high)' },
        { value: 'quantity:desc', label: 'Sort: Stock (high to low)' },
        { value: 'cost_price:desc', label: 'Sort: Cost (high to low)' },
        { value: 'sku:asc', label: 'Sort: SKU' },
      ]}
      filter={{ param: 'category', allLabel: 'All categories', options: categories.map(c => ({ value: c, label: c })) }}
      fields={[
        { key: 'sku', label: 'SKU', required: true }, { key: 'name', label: 'Product name', required: true },
        { key: 'category', label: 'Category' },
        { key: 'supplier_id', label: 'Supplier', type: 'select', numeric: true, options: suppliers.map(s => ({ value: s.id, label: s.name })) },
        { key: 'unit', label: 'Unit', default: 'pcs' },
        { key: 'cost_price', label: 'Cost price (PKR)', type: 'number', min: 0, default: 0 },
        { key: 'sale_price', label: 'Sale price (PKR)', type: 'number', min: 0, default: 0 },
        { key: 'quantity', label: 'Quantity in stock', type: 'number', min: 0, default: 0 },
        { key: 'reorder_level', label: 'Reorder level', type: 'number', min: 0, default: 10 },
      ]}
      columns={[
        { key: 'sku', title: 'SKU', render: r => <span className="font-mono text-xs font-semibold text-slate-700">{r.sku}</span> },
        { key: 'name', title: 'Product', render: r => <span className="font-medium text-slate-900">{r.name}{r.low_stock ? <span className="ml-2 font-mono text-[10px] font-bold uppercase tracking-wide bg-red-600 text-white px-1.5 py-0.5 rounded-sm">Low stock</span> : null}<span className="block text-xs text-zinc-400 font-normal">{r.supplier_name || 'No supplier'}</span></span> },
        { key: 'category', title: 'Category' },
        { key: 'quantity', title: 'Stock', render: r => <span><span className={`font-mono font-bold tabular-nums ${r.low_stock ? 'text-red-600' : 'text-slate-900'}`}>{Number(r.quantity).toLocaleString()} {r.unit}</span><span className="block font-mono text-[10px] text-zinc-400">reorder {r.reorder_level}</span><StockBar quantity={r.quantity} reorder={r.reorder_level} /></span> },
        { key: 'cost_price', title: 'Cost', render: r => <span className="font-mono tabular-nums">{money(r.cost_price)}</span> },
        { key: 'sale_price', title: 'Sale', render: r => <span className="font-mono tabular-nums">{money(r.sale_price)}</span> },
      ]} />}
    {view === 'transactions' && <CrudPage title="Stock Transactions" subtitle="Record stock in (supplier delivery) or stock out (dispatch). Product quantity updates automatically; dispatching more than available stock is blocked."
      endpoint="/api/transactions" addLabel="New Transaction" allowEdit={false} onChanged={loadOptions}
      searchPlaceholder="Search product, SKU or reference..."
      filter={{ param: 'type', allLabel: 'In and Out', options: [{ value: 'in', label: 'Stock In' }, { value: 'out', label: 'Stock Out' }] }}
      fields={[
        { key: 'product_id', label: 'Product', type: 'select', numeric: true, required: true,
          options: products.map(p => ({ value: p.id, label: `${p.name} (${p.sku}) - ${p.quantity} ${p.unit} in stock` })) },
        { key: 'type', label: 'Type', type: 'select', required: true, default: 'in',
          options: [{ value: 'in', label: 'Stock In' }, { value: 'out', label: 'Stock Out' }] },
        { key: 'quantity', label: 'Quantity', type: 'number', min: 1, required: true },
        { key: 'reference', label: 'Reference (PO / Invoice no.)' },
        { key: 'note', label: 'Note' },
      ]}
      columns={[
        { key: 'product_name', title: 'Product', render: r => <span className="font-medium text-slate-900">{r.product_name}<span className="block font-mono text-[11px] text-zinc-400 font-normal">{r.sku}</span></span> },
        { key: 'type', title: 'Type', render: r => <Badge value={r.type} /> },
        { key: 'quantity', title: 'Quantity', render: r => <span className={`font-mono font-bold tabular-nums ${r.type === 'in' ? 'text-emerald-700' : 'text-orange-700'}`}>{r.type === 'in' ? '+' : '-'}{Number(r.quantity).toLocaleString()}</span> },
        { key: 'reference', title: 'Reference', render: r => <span className="font-mono text-xs">{r.reference || '-'}</span> },
        { key: 'note', title: 'Note' },
        { key: 'created_at', title: 'Date', render: r => <span className="font-mono text-xs">{r.created_at}</span> },
      ]} />}
    {view === 'suppliers' && <CrudPage title="Suppliers" subtitle="Supplier directory."
      endpoint="/api/suppliers" searchPlaceholder="Search supplier, contact or city..." onChanged={loadOptions}
      fields={[
        { key: 'name', label: 'Supplier name', required: true }, { key: 'contact_person', label: 'Contact person' },
        { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'city', label: 'City' },
      ]}
      columns={[
        { key: 'name', title: 'Supplier', render: r => <span className="font-medium text-slate-900">{r.name}</span> }, { key: 'contact_person', title: 'Contact' },
        { key: 'phone', title: 'Phone' }, { key: 'email', title: 'Email' }, { key: 'city', title: 'City' },
      ]} />}
    {view === 'lowstock' && <LowStock />}
  </Shell>
}

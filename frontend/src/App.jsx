import { useEffect, useRef, useState } from 'react'
import { LOGIN_API_BASE } from './config.js'
import Login from './components/Login.jsx'
import Homepage from './components/Homepage.jsx'
import Dashboard from './components/Dashboard.jsx'
import Settings from './components/Settings.jsx'
import Reports from './components/Reports.jsx'
import ReportFileManager from './components/ReportFileManager.jsx'

const SYSTEM_CODE = 'O365-Management'

function buildUserFromLoginResponse(data, remember = true) {
  return {
    username: data.username,
    display: data.displayName || data.display || data.username,
    role: data.role || 'user',
    remember,
  }
}

function getActionToken() {
  try {
    const params = new URLSearchParams(window.location.search)
    return (params.get('action') || '').trim()
  } catch {
    return ''
  }
}

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [user, setUser] = useState(null)
  const [hydrated, setHydrated] = useState(false)
  const [path, setPath] = useState(() => window.location.pathname)
  const [hash, setHash] = useState(() => window.location.hash)
  const [search, setSearch] = useState(() => window.location.search)
  const [loginError, setLoginError] = useState('')
  const [autoLoginLoading, setAutoLoginLoading] = useState(false)
  const attemptedActionRef = useRef('')

  const BASE = '/O365'
  const BASE_ROOT = '/O365/'
  const LOGIN = `${BASE}/login`
  const LOGIN_HASH = '#login'

  const navigate = (to) => {
    if (to === BASE) to = BASE_ROOT
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to)
      setPath(to)
      setSearch(window.location.search)
    } else {
      setPath(to)
    }
  }

  const navigateToLogin = () => {
    if (window.location.pathname !== BASE_ROOT || window.location.hash !== LOGIN_HASH) {
      window.history.replaceState({}, '', BASE_ROOT)
      window.location.hash = LOGIN_HASH
      setPath(BASE_ROOT)
      setHash(LOGIN_HASH)
      setSearch(window.location.search)
    } else {
      setPath(BASE_ROOT)
      setHash(LOGIN_HASH)
    }
  }

  const setAuthenticatedUser = (newUser) => {
    setUser(newUser)
    setIsLoggedIn(true)
    try { localStorage.setItem('o365_user', JSON.stringify(newUser)) } catch {}
  }

  const clearLoginSearch = () => {
    window.history.replaceState({}, '', BASE_ROOT)
    setPath(BASE_ROOT)
    setSearch('')
  }

  const authenticate = async (payload, remember = true) => {
    const res = await fetch(`${LOGIN_API_BASE}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data?.error || 'เข้าสู่ระบบไม่สำเร็จ')
    }

    const newUser = buildUserFromLoginResponse(data, remember)
    setAuthenticatedUser(newUser)
    clearLoginSearch()
    window.location.hash = '#Dashboard'
    setHash('#Dashboard')
    return newUser
  }

  useEffect(() => {
    const onPopState = () => {
      setPath(window.location.pathname)
      setHash(window.location.hash)
      setSearch(window.location.search)
    }
    const onHashChange = () => setHash(window.location.hash)
    window.addEventListener('popstate', onPopState)
    window.addEventListener('hashchange', onHashChange)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [])

  useEffect(() => {
    try {
      const raw = localStorage.getItem('o365_user')
      if (raw) {
        const saved = JSON.parse(raw)
        if (saved && saved.username) {
          setUser(saved)
          setIsLoggedIn(true)
        }
      }
    } catch {}
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    const p = window.location.pathname
    const action = getActionToken()

    if (!isLoggedIn) {
      if (p === LOGIN) {
        navigateToLogin()
        return
      }
      if (!action && window.location.hash !== LOGIN_HASH) {
        navigateToLogin()
      }
      return
    }

    const legacyToHash = new Map([
      [`${BASE}/Dashboard`, '#Dashboard'],
      [`${BASE}/Licenses`, '#Licenses'],
      [`${BASE}/Reports`, '#Reports'],
      [`${BASE}/PriceRenewHistory`, '#PriceRenewHistory'],
      [`${BASE}/RenewalSummary`, '#RenewalSummary'],
      [`${BASE}/Settings`, '#Settings'],
      [LOGIN, LOGIN_HASH],
    ])
    if (legacyToHash.has(p)) {
      const hashFrag = legacyToHash.get(p)
      window.history.replaceState({}, '', BASE_ROOT)
      window.location.hash = hashFrag
      setPath(BASE_ROOT)
      setSearch('')
      setHash(hashFrag)
      return
    }

    const h = window.location.hash || hash
    const allowedHashes = new Set([
      LOGIN_HASH,
      '#Dashboard',
      '#Licenses',
      '#Reports',
      '#PriceRenewHistory',
      '#RenewalSummary',
      '#Settings',
    ])
    if (allowedHashes.has(h)) return

    if (p !== BASE_ROOT || window.location.hash !== '#Dashboard') {
      window.history.replaceState({}, '', BASE_ROOT)
      window.location.hash = '#Dashboard'
      setPath(BASE_ROOT)
      setSearch('')
      setHash('#Dashboard')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, hydrated])

  useEffect(() => {
    if (!hydrated || isLoggedIn) return
    const action = getActionToken()
    if (!action) {
      attemptedActionRef.current = ''
      setAutoLoginLoading(false)
      return
    }
    if (attemptedActionRef.current === action) return

    attemptedActionRef.current = action
    let cancelled = false

    ;(async () => {
      try {
        setLoginError('')
        setAutoLoginLoading(true)
        await authenticate({ action, SystemCode: SYSTEM_CODE }, false)
      } catch (err) {
        if (cancelled) return
        setLoginError(err?.message || 'เข้าสู่ระบบไม่สำเร็จ')
        navigateToLogin()
      } finally {
        if (!cancelled) setAutoLoginLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, isLoggedIn, search])

  const handleLogin = async (credentials) => {
    setLoginError('')
    await authenticate({
      username: credentials.username,
      SystemCode: SYSTEM_CODE,
      password: credentials.password,
    }, credentials.remember)
  }

  const handleLogout = async () => {
    try {
      if (user?.username) {
        await fetch(`${LOGIN_API_BASE}/api/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: user.username }),
        })
      }
    } catch {}
    try { localStorage.removeItem('o365_user') } catch {}
    setUser(null)
    setIsLoggedIn(false)
    setLoginError('')
    setAutoLoginLoading(false)
    attemptedActionRef.current = ''
    navigateToLogin()
  }

  if (!hydrated) {
    return null
  }

  if (!isLoggedIn || (path === BASE_ROOT && (window.location.hash || hash) === LOGIN_HASH)) {
    return (
      <Login
        onSubmit={handleLogin}
        externalError={loginError}
        externalLoading={autoLoginLoading}
      />
    )
  }

  const currentHash = window.location.hash || hash
  if (currentHash === '#Licenses') {
    return <Homepage onLogout={handleLogout} user={user} navigate={navigate} />
  }
  if (currentHash === '#Dashboard') {
    return <Dashboard navigate={navigate} user={user} onLogout={handleLogout} />
  }
  if (currentHash === '#Settings') {
    return <Settings navigate={navigate} user={user} onLogout={handleLogout} />
  }
  if (currentHash === '#Reports') {
    return <Reports navigate={navigate} user={user} onLogout={handleLogout} />
  }
  if (currentHash === '#PriceRenewHistory') {
    return (
      <ReportFileManager
        navigate={navigate}
        user={user}
        onLogout={handleLogout}
        reportKey="price-renew-history"
        activeMenu="priceRenewHistory"
        title="Price & Renew History"
        subtitle="จัดการประวัติราคาและไฟล์ต่ออายุ พร้อมอัปโหลด แก้ไข ลบ และดาวน์โหลด"
        hashKey="#PriceRenewHistory"
        includePriceType
      />
    )
  }
  if (currentHash === '#RenewalSummary') {
    return (
      <ReportFileManager
        navigate={navigate}
        user={user}
        onLogout={handleLogout}
        reportKey="renewal-summary"
        activeMenu="renewalSummary"
        title="Renewal Summary"
        subtitle="จัดการไฟล์สรุปการต่ออายุ พร้อมอัปโหลด แก้ไข ลบ และดาวน์โหลด"
        hashKey="#RenewalSummary"
      />
    )
  }

  window.history.replaceState({}, '', BASE_ROOT)
  setPath(BASE_ROOT)
  setSearch('')
  if (window.location.hash !== '#Dashboard') {
    window.location.hash = '#Dashboard'
    setHash('#Dashboard')
  }
  return null
}

export default App

import { useEffect, useRef, useState } from 'react'
import './App.css'
import AuthPage from './AuthPage'
import Workspace from './Workspace'
import logo from './assets/logo.png'

const features = [
  {
    icon: 'users',
    tone: 'blue',
    title: 'Patient Management',
    text: 'Securely store, update, and manage patient records in one place.',
  },
  {
    icon: 'brain',
    tone: 'green',
    title: 'AI Risk Prediction',
    text: 'Planned disease risk prediction using clinically validated models.',
  },
  {
    icon: 'chart',
    tone: 'purple',
    title: 'Interactive Dashboards',
    text: 'Visualize health trends and risk distributions with easy-to-understand dashboards.',
  },
  {
    icon: 'shield',
    tone: 'red',
    title: 'Role-Based Access',
    text: 'Role-based access control ensures data privacy and secure user management.',
  },
]

const navigation = [
  ['#home', 'Home'],
  ['#about', 'About'],
  ['#features', 'Features'],
  ['#how-it-works', 'How It Works'],
  ['#contact', 'Contact'],
]

const resourcePages = {
  '#help': ['Help Center', 'Help resources are not yet available for this prototype.'],
  '#privacy': ['Privacy Policy', 'A privacy policy has not yet been published for this prototype. Do not enter real patient data.'],
  '#terms': ['Terms of Service', 'Terms of service have not yet been published for this prototype.'],
}

function Icon({ name, size = 22 }) {
  const paths = {
    arrow: <path d="M5 12h13m-5-5 5 5-5 5" />,
    users: <><path d="M16 20v-1.6a3.4 3.4 0 0 0-3.4-3.4H6.4A3.4 3.4 0 0 0 3 18.4V20" /><circle cx="9.5" cy="7" r="3.5" /><path d="M21 20v-1.5a3.5 3.5 0 0 0-2.6-3.4M16 3.6a3.5 3.5 0 0 1 0 6.8" /></>,
    brain: <><path d="M12 5a4 4 0 0 0-7.5 2 3.5 3.5 0 0 0 .4 6.7A3.5 3.5 0 0 0 8 19.5a3.8 3.8 0 0 0 4-2.2 3.8 3.8 0 0 0 4 2.2 3.5 3.5 0 0 0 3.1-5.8 3.5 3.5 0 0 0 .4-6.7A4 4 0 0 0 12 5Z" /><path d="M12 5v12M8 8.5c1.4 0 2.5 1 2.5 2.3M16 8.5c-1.4 0-2.5 1-2.5 2.3M8 14c1.4 0 2.5-1 2.5-2.3M16 14c-1.4 0-2.5-1-2.5-2.3" /></>,
    chart: <><path d="M4 19V5M4 19h17" /><path d="m7 15 3-4 3 2 5-7" /><circle cx="18" cy="6" r="1" /></>,
    shield: <path d="M12 3 20 6v5c0 4.7-3.4 8.7-8 10-4.6-1.3-8-5.3-8-10V6l8-3Zm-3.2 8.8 2.2 2.2 4.4-4.5" />,
    lock: <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2" /></>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    chevron: <path d="m6 9 6 6 6-6" />,
  }
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function Logo({ onClick, signedIn = false }) {
  return (
    <a className="logo" href={signedIn ? '#workspace' : '#home'} aria-label={signedIn ? 'Med-Intel workspace' : 'Med-Intel home'} onClick={onClick}>
      <img className="logo-mark" src={logo} alt="" />
      <span><strong>Med-Intel</strong><small>Medical Data Intelligence</small></span>
    </a>
  )
}

function ProfileMenu({ user, onLogout, onUserUpdated }) {
  const menuRef = useRef(null)
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const name = user.fullName || 'Your account'
  const initials = user.fullName ? user.fullName.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toUpperCase() : 'U'

  useEffect(() => {
    function closeOnOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) menuRef.current.open = false
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape' && menuRef.current?.open) {
        menuRef.current.open = false
        menuRef.current.querySelector('summary').focus()
      }
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  async function saveName(event) {
    event.preventDefault()
    setError('')
    if (!fullName.trim()) {
      setError('Please enter your full name.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to save your name.')
      onUserUpdated(result.user)
      menuRef.current.open = false
    } catch (requestError) {
      setError(requestError.message === 'Failed to fetch' ? 'Unable to connect to the server.' : requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return <details className="profile-menu" ref={menuRef}>
    <summary className="profile-trigger"><span className="profile-avatar" aria-hidden="true">{initials}</span><span className="profile-name">{name}</span><Icon name="chevron" size={16} /></summary>
    <div className="profile-dropdown">
      <div className="profile-details"><strong>{name}</strong><span>{user.role}</span></div>
      {!user.fullName && <form className="profile-name-form" onSubmit={saveName}>
        <label htmlFor="profile-name">Add your full name</label>
        <input id="profile-name" type="text" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" maxLength={100} required />
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save name'}</button>
      </form>}
      <button type="button" onClick={onLogout} disabled={saving}>Log out</button>
    </div>
  </details>
}

function DashboardPreview() {
  return (
    <div className="device-wrap" aria-label="Med-Intel analytics dashboard preview">
      <div className="device">
        <div className="device-top"><span /><span /><span /></div>
        <div className="dashboard">
          <aside className="dash-side">
            <img className="dash-logo" src={logo} alt="" />
            <i className="active" /><i /><i /><i /><i />
          </aside>
          <div className="dash-main">
            <div className="dash-head"><div className="dash-title"><b>Dashboard</b><small>Overview of patient health data</small></div><div className="avatar">AK</div></div>
            <div className="stat-row"><div><small>Total Patients</small><b>1,248</b><em>↑ 12%</em></div><div><small>New Records</small><b>86</b><em>↑ 8%</em></div><div><small>High Risk</small><b>142</b><em>↑ 15%</em></div></div>
            <div className="chart-row"><div className="chart-card"><div className="card-title">Risk Distribution <span>This Month⌄</span></div><div className="donut"><span>1,248<small>Total</small></span></div><ul><li><i className="green-dot" /> Low Risk <b>52.2%</b></li><li><i className="yellow-dot" /> Medium Risk <b>36.4%</b></li><li><i className="red-dot" /> High Risk <b>11.4%</b></li></ul></div><div className="chart-card line-card"><div className="card-title">Risk Trend Overview <span>Last 6 Months⌄</span></div><svg viewBox="0 0 220 100" preserveAspectRatio="none"><path className="line-red" d="M4 82 44 61 80 67 117 35 154 61 190 44 216 15" /><path className="line-yellow" d="M4 89 44 78 80 83 117 65 154 73 190 86 216 70" /><path className="line-green" d="M4 94 44 91 80 93 117 89 154 90 190 86 216 82" /></svg><div className="months">Dec Jan Feb Mar Apr May</div></div></div>
          </div>
        </div>
      </div>
      <div className="security-badge"><Icon name="lock" size={22} /><span><b>Prototype preview</b><small>Illustrative data only</small></span></div>
    </div>
  )
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [page, setPage] = useState(window.location.hash)
  const [user, setUser] = useState(null)
  const [sessionError, setSessionError] = useState('')
  const [demoWarning, setDemoWarning] = useState('')
  const [sessionLoading, setSessionLoading] = useState(true)

  useEffect(() => {
    const handleHash = () => {
      setPage(window.location.hash)
      setMenuOpen(false)
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    window.addEventListener('hashchange', handleHash)
    return () => window.removeEventListener('hashchange', handleHash)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function loadSession() {
      try {
        const response = await fetch('/api/auth/me', { signal: controller.signal })
        if (response.status === 401) return
        if (!response.ok) throw new Error('Unable to check your session.')
        const result = await response.json()
        setUser(result.user)
        setDemoWarning(result.demoWarning || '')
      } catch (error) {
        if (error.name !== 'AbortError') setSessionError('Unable to connect to the authentication server.')
      } finally {
        if (!controller.signal.aborted) setSessionLoading(false)
      }
    }
    loadSession()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (user && page !== '#workspace') window.location.replace('#workspace')
  }, [user, page])

  async function logout() {
    setSessionError('')
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Unable to log out. Please try again.')
      setUser(null)
      setDemoWarning('')
      setMenuOpen(false)
      window.location.hash = '#home'
    } catch (error) {
      setSessionError(error.message === 'Failed to fetch' ? 'Unable to connect to the authentication server.' : error.message)
    }
  }

  const currentPage = page || '#home'

  return (
    <div className="site-shell">
      <header className="navbar">
        <Logo signedIn={Boolean(user)} onClick={() => setMenuOpen(false)} />
        <button className="menu-toggle" type="button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu" aria-expanded={menuOpen} aria-controls="main-navigation"><Icon name={menuOpen ? 'close' : 'menu'} /></button>
        <nav id="main-navigation" aria-label="Main navigation" className={menuOpen ? 'open' : ''}>
          {!user && !sessionLoading && navigation.map(([href, label]) => (
            <a key={href} className={currentPage === href ? 'current' : undefined} aria-current={currentPage === href ? 'page' : undefined} href={href} onClick={() => setMenuOpen(false)}>{label}</a>
          ))}
          {user ? <>
            <a className={currentPage === '#workspace' ? 'current' : undefined} aria-current={currentPage === '#workspace' ? 'page' : undefined} href="#workspace" onClick={() => setMenuOpen(false)}>Workspace</a>
            <ProfileMenu user={user} onLogout={logout} onUserUpdated={setUser} />
          </> : !sessionLoading && <>
            <a className="login-button" href="#login" onClick={() => setMenuOpen(false)}>Login</a>
            <a className="signup-button" href="#signup" onClick={() => setMenuOpen(false)}>Sign up</a>
          </>}
        </nav>
      </header>

      {sessionError && <div className="session-error" role="alert">{sessionError}</div>}
      {demoWarning && <div className="session-warning" role="status">{demoWarning}</div>}
      {sessionLoading ? <main className="auth-page">Checking your session...</main> : user ? (
        <Workspace user={user} />
      ) : page === '#login' || page === '#signup' ? (
        <AuthPage key={page} mode={page.slice(1)} onAuthenticated={(authenticatedUser, warning) => { setUser(authenticatedUser); setSessionError(''); setDemoWarning(warning) }} />
      ) : page === '#workspace' ? (
        <main className="auth-page"><div className="auth-card"><h1>Sign in required</h1><p>Please sign in to access your workspace.</p><a href="#login">Go to login</a></div></main>
      ) : <>
      <main>
        {currentPage === '#home' && <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow"><span /> MEDICAL DATA INTELLIGENCE</div>
            <h1>Intelligent healthcare.<br /><span>Smarter decisions.</span></h1>
            <p>Med-Intel is a medical data intelligence prototype. Clinical prediction and report analysis are not yet available.</p>
            <div className="hero-actions"><a className="primary-button" href="#signup">Get Started <Icon name="arrow" size={18} /></a><a className="secondary-button" href="#how-it-works">Learn More</a></div>
            <div className="hero-proof"><span className="proof-avatars"><i>DR</i><i>SM</i><i>AK</i></span><span><b>Designed for care teams</b><small>Prototype in development</small></span></div>
          </div>
          <DashboardPreview />
        </section>}

        {currentPage === '#features' && <section className="features-section page-section">
          <div className="section-heading"><span className="section-kicker">POWERFUL TOOLS, SIMPLE EXPERIENCE</span><h1>Everything you need to make<br /><span>better healthcare decisions.</span></h1><p>Explore the tools and planned capabilities of Med-Intel.</p></div>
          <div className="feature-grid">{features.map((feature) => <article className="feature-card" key={feature.title}><div className={`feature-icon ${feature.tone}`}><Icon name={feature.icon} size={27} /></div><h3>{feature.title}</h3><p>{feature.text}</p><a href="#how-it-works" aria-label={`Learn more about ${feature.title}`}>Learn more <Icon name="arrow" size={15} /></a></article>)}</div>
        </section>}

        {currentPage === '#about' && <section className="page-section about-page">
          <div className="section-heading"><span className="section-kicker">ABOUT MED-INTEL</span><h1>Intelligent healthcare. <span>Smarter decisions.</span></h1><p>Med-Intel is a medical data intelligence prototype exploring how organized health information can support care teams.</p></div>
          <div className="about-grid">
            <article className="about-card"><div className="feature-icon blue"><Icon name="users" size={27} /></div><h2>What the project does</h2><p>Med-Intel brings basic patient record management into one workspace. Records include information such as age, glucose, blood pressure, and BMI.</p></article>
            <article className="about-card"><div className="feature-icon green"><Icon name="shield" size={27} /></div><h2>Built around roles</h2><p>Patients can manage their own record, while doctors can access assigned patients. Administrators manage roles and patient assignments.</p></article>
            <article className="about-card"><div className="feature-icon purple"><Icon name="brain" size={27} /></div><h2>Looking ahead</h2><p>Disease risk prediction and report analysis are planned, but are not available. The dashboard on the home page is an illustration, not live patient data.</p></article>
          </div>
          <div className="trust-banner"><div className="trust-icon"><Icon name="lock" size={31} /></div><div><h2>Prototype only</h2><p>Do not use real patient data or make clinical decisions with Med-Intel. Security, regulatory compliance, and clinical suitability must be independently assessed before use.</p></div></div>
          <div className="about-actions"><a className="primary-button" href="#features">Explore features <Icon name="arrow" size={18} /></a><a className="secondary-button" href="#how-it-works">How it works</a></div>
        </section>}

        {currentPage === '#how-it-works' && <section className="workflow-section page-section"><div className="section-heading"><span className="section-kicker">HOW MED-INTEL WORKS</span><h1>From patient data to <span>actionable insight.</span></h1><p>A planned workflow designed around care teams.</p></div><div className="workflow-steps"><div><b>01</b><h3>Manage records</h3><p>Keep structured patient information organized and accessible.</p></div><div><b>02</b><h3>Run predictions</h3><p>Planned after appropriate clinical model validation.</p></div><div><b>03</b><h3>Review insights</h3><p>Planned for review by qualified clinicians.</p></div></div></section>}

        {currentPage === '#contact' && <section className="page-section"><div className="section-heading"><span className="section-kicker">GET IN TOUCH</span><h1>Contact <span>Med-Intel.</span></h1><p>Contact information is not yet available for this prototype.</p></div></section>}

        {resourcePages[currentPage] && <section className="page-section"><div className="section-heading"><span className="section-kicker">MED-INTEL RESOURCES</span><h1>{resourcePages[currentPage][0]}</h1><p>{resourcePages[currentPage][1]}</p></div></section>}

        {!navigation.some(([href]) => href === currentPage) && !resourcePages[currentPage] && <section className="page-section"><div className="section-heading"><h1>Page not found</h1><p>This page is not available.</p><a className="secondary-button" href="#home">Return home</a></div></section>}
      </main>

      <footer><div className="footer-main"><Logo /><div><h4>Quick Links</h4><a href="#home">Home</a><a href="#about">About</a><a href="#features">Features</a><a href="#how-it-works">How It Works</a><a href="#contact">Contact</a></div><div><h4>Resources</h4><a href="#help">Help Center</a><a href="#privacy">Privacy Policy</a><a href="#terms">Terms of Service</a></div><div><h4>Connect with us</h4><a href="#contact">Contact Med-Intel</a></div></div><div className="footer-bottom">© 2026 Med-Intel. All rights reserved.</div></footer>
      </>}
    </div>
  )
}

export default App

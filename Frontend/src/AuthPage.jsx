import { useState } from 'react'
import './AuthPage.css'

export default function AuthPage({ mode, onAuthenticated }) {
  const signup = mode === 'signup'
  const [values, setValues] = useState({ fullName: '', email: '', phone: '', password: '', confirmPassword: '', role: 'patient', demoCode: '' })
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function update(event) {
    setValues({ ...values, [event.target.name]: event.target.value })
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (signup && !values.fullName.trim()) {
      setError('Please enter your full name.')
      return
    }
    if (signup && values.password !== values.confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    if (new TextEncoder().encode(values.password).length > 72) {
      setError('Password must be at most 72 UTF-8 bytes.')
      return
    }
    setPending(true)
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to continue. Please try again.')
      onAuthenticated(result.user, result.demoWarning || '')
      window.location.hash = '#workspace'
    } catch (requestError) {
      setError(requestError.message === 'Failed to fetch' ? 'Cannot reach the server. Please try again.' : requestError.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="auth-page auth-page-background">
      <div className="auth-card">
        <span className="section-kicker">MED-INTEL ACCOUNT</span>
        <h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
        <p>{signup ? 'Sign up to get started with Med-Intel.' : 'Log in to your Med-Intel account.'}</p>
        <form onSubmit={submit}>
          {signup && <>
            <label htmlFor="auth-name">Full name</label>
            <input id="auth-name" name="fullName" type="text" value={values.fullName} onChange={update} autoComplete="name" maxLength={100} required />
          </>}
          <label htmlFor="auth-email">Email address</label>
          <input id="auth-email" name="email" type="email" value={values.email} onChange={update} autoComplete="email" maxLength={254} required />
          {signup && <>
            <label htmlFor="auth-role">Account type</label>
            <select id="auth-role" name="role" value={values.role} onChange={update}>
              <option value="patient">Patient</option>
              <option value="doctor">Doctor</option>
            </select>
            <small className="auth-hint">Doctors can access only patients assigned by an administrator.</small>
            <label htmlFor="auth-phone">Phone number</label>
            <input id="auth-phone" name="phone" type="tel" value={values.phone} onChange={update} autoComplete="tel" maxLength={20} required />
            <details className="demo-code">
              <summary>Have a demo setup code?</summary>
              <label htmlFor="auth-demo-code">Demo setup code</label>
              <input id="auth-demo-code" name="demoCode" type="password" value={values.demoCode} onChange={update} autoComplete="off" maxLength={128} />
              <small>For the demo administrator account, select Patient as the account type.</small>
            </details>
          </>}
          <label htmlFor="auth-password">Password</label>
          <input id="auth-password" name="password" type="password" value={values.password} onChange={update} autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 8 : undefined} required />
          {signup && <>
            <small className="auth-hint">At least 8 characters, up to 72 UTF-8 bytes.</small>
            <label htmlFor="auth-confirm">Re-enter password</label>
            <input id="auth-confirm" name="confirmPassword" type="password" value={values.confirmPassword} onChange={update} autoComplete="new-password" required />
          </>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className="auth-submit" type="submit" disabled={pending}>{pending ? 'Please wait...' : signup ? 'Create account' : 'Login'}</button>
        </form>
        <p className="auth-switch">{signup ? 'Already have an account?' : 'New to Med-Intel?'} <a href={signup ? '#login' : '#signup'}>{signup ? 'Login' : 'Sign up'}</a></p>
      </div>
    </main>
  )
}

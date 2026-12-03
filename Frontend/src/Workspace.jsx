import { useCallback, useEffect, useState } from 'react'
import './Workspace.css'

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  if (response.status === 204) return null
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Request failed.')
  return result
}

const emptyRecord = { name: '', age: '', glucose: '', systolicBP: '', diastolicBP: '', bmi: '' }
const fields = [
  ['name', 'Name', 'text'],
  ['age', 'Age (years)', 'number'],
  ['glucose', 'Glucose (mg/dL)', 'number'],
  ['systolicBP', 'Systolic blood pressure (mmHg)', 'number'],
  ['diastolicBP', 'Diastolic blood pressure (mmHg)', 'number'],
  ['bmi', 'BMI (kg/m²)', 'number'],
]

function PatientWorkspace({ user, records, canRead, error }) {
  const record = records.find((item) => item.patientId === user.id)
  const updatedAt = record?.updatedAt ? new Date(record.updatedAt) : null
  const updatedLabel = updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : 'Update date unavailable'
  const showDemo = !error && canRead && record?.demo === true

  return <main className="workspace patient-workspace">
    <div className="patient-heading"><div><span className="patient-eyebrow">YOUR HEALTH INFORMATION</span><h1>Patient workspace</h1><p>{user.fullName ? `Welcome, ${user.fullName}. ` : 'Welcome. '}View your latest available record here.</p></div><span className="patient-readonly">Read-only view</span></div>
    <p className="workspace-notice">Prototype only: do not use this application for real patient data or clinical decisions.</p>
    {error && <p className="workspace-error" role="alert">{error}</p>}
    <div className="patient-layout">
      <div className="patient-main">
        <section className="patient-record">
          <div className="patient-section-heading"><div><span className="patient-eyebrow">YOUR INFORMATION</span><h2>Latest record</h2><p>Your current saved record is displayed below.</p></div>{record && <span className="patient-date">{record.demo ? 'Demo data - ' : ''}{updatedLabel}</span>}</div>
          {error ? <p className="patient-empty">Your record could not be loaded.</p> : !canRead ? <p className="patient-empty">Your record is not available for this account.</p> : record ? <dl className="patient-record-grid">
            {fields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{record[key] ?? 'Not available'}</dd></div>)}
          </dl> : <p className="patient-empty">No record is available yet. Once a record is added for your account, it will appear here.</p>}
        </section>
        <div className="patient-updates">
          <section><span className="patient-eyebrow">REPORTS</span><h2>Reports and updates</h2>{showDemo ? <><span className="patient-demo-label">Example report</span><h3>Current record summary</h3><p>Glucose: {record.glucose ?? 'Not available'} mg/dL<br />Blood pressure: {record.systolicBP ?? 'Not available'}/{record.diastolicBP ?? 'Not available'} mmHg<br />BMI: {record.bmi ?? 'Not available'}</p><p className="patient-update-date">{updatedLabel} - not a clinical report.</p></> : <p>Report sharing and updates are not available in this prototype yet.</p>}</section>
          <section><span className="patient-eyebrow">CARE TEAM</span><h2>Doctor feedback</h2>{showDemo ? <><span className="patient-demo-label">Example doctor-style note</span><p>“Your demo measurements are available in this report. This space can be used to share updates from your care team.”</p><p className="patient-update-date">Simulated example, not written or reviewed by a doctor.</p></> : <p>Doctor feedback is not available in this prototype yet.</p>}</section>
        </div>
      </div>
      <aside aria-label="AI report feedback">
        <section className="patient-ai"><span className="patient-eyebrow">AI REPORT FEEDBACK</span><h2>Report overview</h2>{showDemo ? <><span className="patient-demo-label">Simulated example - not AI-generated</span><p>This example report lists glucose ({record.glucose ?? 'not available'} mg/dL), blood pressure ({record.systolicBP ?? 'not available'}/{record.diastolicBP ?? 'not available'} mmHg), and BMI ({record.bmi ?? 'not available'}).</p><p>No AI analysis has been performed. This preview is not medical advice.</p></> : <p>AI report analysis is not available in this prototype.</p>}</section>
      </aside>
    </div>
  </main>
}

export default function Workspace({ user }) {
  const [accounts, setAccounts] = useState([])
  const [records, setRecords] = useState([])
  const [permissions, setPermissions] = useState([])
  const [selected, setSelected] = useState('')
  const [drafts, setDrafts] = useState({})
  const [users, setUsers] = useState([])
  const [selectedDoctor, setSelectedDoctor] = useState('')
  const [roles, setRoles] = useState([])
  const [assignments, setAssignments] = useState([])
  const [roleName, setRoleName] = useState('')
  const [roleRead, setRoleRead] = useState(true)
  const [roleWrite, setRoleWrite] = useState(false)
  const [assignment, setAssignment] = useState({ patientId: '', clinicianId: '' })
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const access = await api('/access')
    setPermissions(access.permissions)
    if (access.permissions.includes('patients.read') && user.role === 'patient') {
      const patientRecords = await api('/patients')
      setRecords(patientRecords.patients)
    } else if (access.permissions.includes('patients.read')) {
      const [patientAccounts, patientRecords] = await Promise.all([api('/patient-accounts'), api('/patients')])
      setAccounts(patientAccounts.patients)
      setRecords(patientRecords.patients)
      setSelected((current) => patientAccounts.patients.some((item) => item.id === current) ? current : (patientAccounts.patients[0]?.id || ''))
    } else {
      setAccounts([])
      setRecords([])
    }
    if (user.role === 'admin') {
      const [userData, roleData, assignmentData] = await Promise.all([api('/admin/users'), api('/admin/roles'), api('/admin/assignments')])
      setUsers(userData.users)
      setSelectedDoctor((current) => userData.users.some((item) => item.id === current && item.role === 'doctor') ? current : (userData.users.find((item) => item.role === 'doctor')?.id || ''))
      setRoles(roleData.roles)
      setAssignments(assignmentData.assignments)
    }
    setDrafts({})
  }, [user.role])

  useEffect(() => {
    let active = true
    Promise.resolve().then(refresh).catch((requestError) => { if (active) setError(requestError.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [refresh])

  async function perform(action, success) {
    setError('')
    setMessage('')
    try {
      await action()
      await refresh()
      setMessage(success)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  function saveRecord(event) {
    event.preventDefault()
    const body = Object.fromEntries(fields.map(([key, , type]) => [key, type === 'number' ? Number(form[key]) : form[key]]))
    perform(() => api(`/patients/${selected}`, { method: 'PUT', body }), 'Patient record saved.')
  }

  const existing = records.some((item) => item.patientId === selected)
  const form = drafts[selected] || records.find((item) => item.patientId === selected) || emptyRecord
  const clinicians = users.filter((item) => item.role === 'doctor' || roles.some((role) => role.name === item.role))
  const doctors = users.filter((item) => item.role === 'doctor')
  const doctor = doctors.find((item) => item.id === selectedDoctor)
  const doctorAssignments = assignments.filter((item) => item.clinicianId === selectedDoctor)
  const patientUsers = users.filter((item) => item.role === 'patient')
  const isDoctor = user.role === 'doctor'
  const patientsWithRecords = accounts.filter((account) => records.some((record) => record.patientId === account.id)).length

  if (loading) return <main className="workspace">Loading workspace...</main>
  if (user.role === 'patient') return <PatientWorkspace user={user} records={records} canRead={permissions.includes('patients.read')} error={error} />
  return <main className={`workspace${isDoctor ? ' doctor-workspace' : ''}`}>
    {isDoctor ? <div className="doctor-heading">
      <div><span className="doctor-eyebrow">CLINICAL WORKSPACE</span><h1>Doctor workspace</h1><p>Manage your assigned patient records in one place.</p></div>
      <div className="doctor-account"><span className="doctor-avatar" aria-hidden="true">DR</span><span><b>Doctor account</b><small>{user.fullName || 'Your account'}</small></span></div>
    </div> : <>
      <h1>{user.role === 'admin' ? 'Administrator' : user.role === 'patient' ? 'Patient' : 'Clinical'} workspace</h1>
      <p>Signed in as {user.fullName || 'Your account'} ({user.role}).</p>
    </>}
    <p className="workspace-notice">Prototype only: do not enter real patient data. Clinical predictions and OpenAI report analysis are not available.</p>
    {error && <p className="workspace-error" role="alert">{error}</p>}
    {message && <p className="workspace-success" role="status">{message}</p>}
    {isDoctor && !error && permissions.includes('patients.read') && <div className="doctor-overview" aria-label="Patient overview">
      <div className="doctor-stat"><span>Assigned patients</span><strong>{accounts.length}</strong><small>Patients available to you</small></div>
      <div className="doctor-stat"><span>Records available</span><strong>{patientsWithRecords}</strong><small>Assigned patients with a record</small></div>
      <div className="doctor-stat"><span>Records not created</span><strong>{accounts.length - patientsWithRecords}</strong><small>Assigned patients without a record</small></div>
    </div>}
    {permissions.includes('patients.read') && <section className={isDoctor ? 'doctor-records' : undefined}>
      {isDoctor ? <div className="doctor-section-heading"><div><span className="doctor-eyebrow">PATIENT MANAGEMENT</span><h2>Patient records</h2><p>Select an assigned patient to view or update their record.</p></div><span className="doctor-section-badge">Assigned patients</span></div> : <h2>Patient records</h2>}
      {accounts.length === 0 ? isDoctor ? <div className="doctor-empty"><div className="doctor-empty-icon" aria-hidden="true">+</div><h3>No patients assigned yet</h3><p>An administrator must assign patients to you before their records appear here.</p></div> : <p>No accessible patient accounts. An administrator must assign patients to clinicians.</p> : <>
        <label htmlFor="patient-select">{isDoctor ? 'Select patient' : 'Patient'}</label>
        <select id="patient-select" value={selected} onChange={(event) => setSelected(event.target.value)}>
          {accounts.map((item) => <option key={item.id} value={item.id}>{item.email}</option>)}
        </select>
        {isDoctor ? <p className="doctor-record-status">{existing ? `${form.demo ? 'Demo data - ' : ''}Record available` : 'No record has been created for this patient yet.'}</p> : existing ? form.demo && <p>Demo data</p> : <p>No record has been created for this patient yet.</p>}
        <form onSubmit={saveRecord} className="record-form">
          {fields.map(([key, label, type]) => <div key={key}>
            <label htmlFor={`record-${key}`}>{label}</label>
            <input id={`record-${key}`} type={type} step={type === 'number' && key !== 'age' ? 'any' : undefined} value={form[key]} onChange={(event) => setDrafts({ ...drafts, [selected]: { ...form, [key]: event.target.value } })} required disabled={!permissions.includes('patients.write')} />
          </div>)}
          {permissions.includes('patients.write') && <div className="workspace-actions"><button type="submit">Save record</button>{existing && <button type="button" className="danger" onClick={() => {
            if (window.confirm('Delete this patient record? This cannot be undone.')) perform(() => api(`/patients/${selected}`, { method: 'DELETE' }), 'Patient record deleted.')
          }}>Delete record</button>}</div>}
        </form>
      </>}
    </section>}
    {user.role === 'admin' && <>
      <section>
        <h2>Doctor records</h2>
        <p>View doctor account details and their assigned patients. Doctor registration does not verify credentials.</p>
        {error && users.length === 0 ? <p>Doctor records could not be loaded.</p> : doctors.length === 0 ? <p>No doctor accounts are available.</p> : <>
          <label htmlFor="doctor-select">Doctor</label>
          <select id="doctor-select" value={selectedDoctor} onChange={(event) => setSelectedDoctor(event.target.value)}>
            {doctors.map((item) => <option key={item.id} value={item.id}>{item.fullName ? `${item.fullName} (${item.email})` : item.email}</option>)}
          </select>
          {doctor && <>
            <dl className="patient-record-grid">
              <div><dt>Full name</dt><dd>{doctor.fullName || 'Not available'}</dd></div>
              <div><dt>Email address</dt><dd>{doctor.email}</dd></div>
              <div><dt>Phone number</dt><dd>{doctor.phone || 'Not available'}</dd></div>
            </dl>
            <h3>Assigned patients</h3>
            {doctorAssignments.length ? <ul className="doctor-patient-list">{doctorAssignments.map((item) => <li key={item.patientId}>{users.find((account) => account.id === item.patientId)?.email || 'Patient account unavailable'}</li>)}</ul> : <p>No patients assigned to this doctor.</p>}
            <p className="doctor-record-hint">Manage assignments in the Patient assignments section below.</p>
          </>}
        </>}
      </section>
      <section>
        <h2>Accounts and roles</h2>
        <p>Only administrators can change roles. Role changes take effect on the next request.</p>
        {users.map((account) => <div className="account-row" key={account.id}>
          <span>{account.email}</span>
          <label htmlFor={`role-${account.id}`} className="visually-hidden">Role for {account.email}</label>
          <select id={`role-${account.id}`} value={account.role} disabled={account.id === user.id} onChange={(event) => perform(() => api(`/admin/users/${account.id}/role`, { method: 'PUT', body: { role: event.target.value } }), 'Role updated.')}>
            {[...new Set(['patient', 'doctor', 'admin', ...roles.map((role) => role.name), account.role])].map((role) => <option key={role} value={role}>{role}</option>)}
          </select>
        </div>)}
        <h3>Create or update a custom role</h3>
        <form onSubmit={(event) => {
          event.preventDefault()
          const rolePermissions = [...(roleRead ? ['patients.read'] : []), ...(roleWrite ? ['patients.write'] : [])]
          const existingRole = roles.some((role) => role.name === roleName)
          perform(() => api(existingRole ? `/admin/roles/${roleName}` : '/admin/roles', { method: existingRole ? 'PUT' : 'POST', body: existingRole ? { permissions: rolePermissions } : { name: roleName, permissions: rolePermissions } }), 'Custom role saved.')
        }}>
          <label htmlFor="role-name">Role name (lowercase letters, numbers, hyphens or underscores)</label>
          <input id="role-name" value={roleName} onChange={(event) => setRoleName(event.target.value)} pattern="[a-z][a-z0-9_-]{1,39}" required />
          <label className="check"><input type="checkbox" checked={roleRead} onChange={(event) => { setRoleRead(event.target.checked); if (!event.target.checked) setRoleWrite(false) }} /> Read assigned patient records</label>
          <label className="check"><input type="checkbox" checked={roleWrite} onChange={(event) => { setRoleWrite(event.target.checked); if (event.target.checked) setRoleRead(true) }} /> Write assigned patient records</label>
          <button type="submit">Save role</button>
        </form>
        <p>Existing custom roles: {roles.map((role) => `${role.name} (${role.permissions.join(', ') || 'no permissions'})`).join('; ') || 'none'}</p>
      </section>
      <section>
        <h2>Patient assignments</h2>
        <form onSubmit={(event) => { event.preventDefault(); perform(() => api('/admin/assignments', { method: 'POST', body: assignment }), 'Assignment saved.') }}>
          <label htmlFor="assign-patient">Patient</label>
          <select id="assign-patient" required value={assignment.patientId} onChange={(event) => setAssignment({ ...assignment, patientId: event.target.value })}><option value="">Select a patient</option>{patientUsers.map((item) => <option value={item.id} key={item.id}>{item.email}</option>)}</select>
          <label htmlFor="assign-clinician">Doctor or custom-role user</label>
          <select id="assign-clinician" required value={assignment.clinicianId} onChange={(event) => setAssignment({ ...assignment, clinicianId: event.target.value })}><option value="">Select a user</option>{clinicians.map((item) => <option value={item.id} key={item.id}>{item.email} ({item.role})</option>)}</select>
          <button type="submit">Assign patient</button>
        </form>
        {assignments.map((item) => <div className="account-row" key={`${item.patientId}-${item.clinicianId}`}>
          <span>{users.find((account) => account.id === item.patientId)?.email || item.patientId} → {users.find((account) => account.id === item.clinicianId)?.email || item.clinicianId}</span>
          <button className="danger" type="button" onClick={() => perform(() => api(`/admin/assignments/${item.patientId}/${item.clinicianId}`, { method: 'DELETE' }), 'Assignment removed.')}>Remove</button>
        </div>)}
      </section>
    </>}
  </main>
}

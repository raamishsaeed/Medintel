import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { ObjectId } from 'mongodb'
import { createDemoSupport } from './demo.js'

const SESSION_MS = 7 * 24 * 60 * 60 * 1000
const COOKIE_NAME = 'medintel_session'
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12)

const hashToken = (token) => createHash('sha256').update(token).digest('hex')
const validEmail = (email) => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const validPassword = (password) => typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password, 'utf8') <= 72
const validPhone = (phone) => typeof phone === 'string' && /^\+?[0-9 ()-]{7,20}$/.test(phone) && phone.replace(/\D/g, '').length >= 7
const validFullName = (name) => typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 100 && !/[\u0000-\u001f\u007f]/.test(name)
const PERMISSIONS = ['patients.read', 'patients.write']
const BUILTIN_ROLES = ['patient', 'doctor', 'admin']
const validPermissions = (permissions) => Array.isArray(permissions) &&
  permissions.every((permission) => PERMISSIONS.includes(permission)) &&
  new Set(permissions).size === permissions.length &&
  (!permissions.includes('patients.write') || permissions.includes('patients.read'))
const publicUser = (user) => ({ id: String(user._id), email: user.email, role: user.role || 'patient' })
const authenticatedUser = (user) => ({ ...publicUser(user), fullName: user.fullName || '' })
const parseId = (value) => ObjectId.isValid(value) && /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null

export function createApp(db, { secureCookies = false, rateLimitMax = 20, demoSetupCode } = {}) {
  const app = express()
  const users = db.collection('users')
  const sessions = db.collection('sessions')
  const patients = db.collection('patients')
  const assignments = db.collection('assignments')
  const roles = db.collection('roles')
  const demo = demoSetupCode ? createDemoSupport(db, demoSetupCode) : null
  const cookieOptions = { httpOnly: true, secure: secureCookies, sameSite: 'strict', path: '/' }

  app.disable('x-powered-by')
  app.use(express.json({ limit: '8kb' }))

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: rateLimitMax,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again later.' },
  })

  async function createSession(res, user) {
    const token = randomBytes(32).toString('hex')
    await sessions.insertOne({ tokenHash: hashToken(token), userId: user._id, expiresAt: new Date(Date.now() + SESSION_MS) })
    res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: SESSION_MS })
  }

  async function currentSession(req) {
    const match = (req.headers.cookie || '').match(/(?:^|;\s*)medintel_session=([a-f0-9]{64})(?:;|$)/)
    if (!match) return null
    return sessions.findOne({ tokenHash: hashToken(match[1]), expiresAt: { $gt: new Date() } })
  }

  app.post('/api/auth/signup', authLimiter, async (req, res) => {
    const { fullName, email, phone, password, confirmPassword, role = 'patient', demoCode } = req.body || {}
    if (!validFullName(fullName) || !validEmail(email) || !validPhone(phone) || !validPassword(password) || password !== confirmPassword || !['patient', 'doctor'].includes(role)) {
      return res.status(400).json({ error: 'Enter a full name (up to 100 characters), a valid email and phone number, and matching passwords of at least 8 characters (up to 72 UTF-8 bytes).' })
    }

    const normalizedEmail = email.trim().toLowerCase()
    const demoRole = demo?.signupRole(normalizedEmail, role, demoCode) || { role }
    if (demoRole.error) return res.status(403).json({ error: demoRole.error })
    const passwordHash = await bcrypt.hash(password, 12)
    const user = { fullName: fullName.trim(), email: normalizedEmail, phone: phone.trim(), passwordHash, role: demoRole.role, createdAt: new Date() }
    try {
      const result = await users.insertOne(user)
      user._id = result.insertedId
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: 'An account with this email already exists.' })
      throw error
    }
    let demoWarning = ''
    if (demo) {
      try {
        demoWarning = await demo.sync(user)
      } catch (error) {
        console.error('Demo setup failed after account creation:', error.name)
        return res.status(500).json({ error: 'Account created, but demo setup failed. Please log in to retry.' })
      }
    }
    await createSession(res, user)
    return res.status(201).json({ user: authenticatedUser(user), ...(demoWarning && { demoWarning }) })
  })

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const { email, password } = req.body || {}
    if (!validEmail(email) || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Enter a valid email and password.' })
    }
    const user = await users.findOne({ email: email.trim().toLowerCase() })
    const matches = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH)
    if (!user || !matches) return res.status(401).json({ error: 'Invalid email or password.' })
    const demoWarning = demo ? await demo.sync(user) : ''
    await createSession(res, user)
    return res.json({ user: authenticatedUser(user), ...(demoWarning && { demoWarning }) })
  })

  app.get('/api/auth/me', async (req, res) => {
    const session = await currentSession(req)
    if (!session) return res.status(401).json({ error: 'Not signed in.' })
    const user = await users.findOne({ _id: session.userId })
    if (!user) return res.status(401).json({ error: 'Not signed in.' })
    const demoWarning = demo ? await demo.sync(user) : ''
    return res.json({ user: authenticatedUser(user), ...(demoWarning && { demoWarning }) })
  })

  app.post('/api/auth/logout', async (req, res) => {
    const session = await currentSession(req)
    if (session) await sessions.deleteOne({ tokenHash: session.tokenHash })
    res.clearCookie(COOKIE_NAME, cookieOptions)
    return res.status(204).end()
  })

  app.use('/api', async (req, res, next) => {
    const session = await currentSession(req)
    if (!session) return res.status(401).json({ error: 'Not signed in.' })
    const user = await users.findOne({ _id: session.userId })
    if (!user) return res.status(401).json({ error: 'Not signed in.' })
    req.user = user
    next()
  })

  app.put('/api/profile', async (req, res) => {
    const { fullName } = req.body || {}
    if (!validFullName(fullName)) return res.status(400).json({ error: 'Enter a full name of up to 100 characters.' })
    const normalizedName = fullName.trim()
    const result = await users.updateOne({ _id: req.user._id }, { $set: { fullName: normalizedName } })
    if (!result.matchedCount) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ user: authenticatedUser({ ...req.user, fullName: normalizedName }) })
  })

  function adminOnly(req, res, next) {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' })
    next()
  }

  app.get('/api/access', async (req, res) => {
    const role = req.user.role || 'patient'
    const customRole = BUILTIN_ROLES.includes(role) ? null : await roles.findOne({ name: role })
    res.json({ permissions: role === 'patient' ? ['patients.read'] : BUILTIN_ROLES.includes(role) ? PERMISSIONS : (customRole?.permissions || []) })
  })

  async function canAccess(user, patientId, permission) {
    const role = user.role || 'patient'
    if (role === 'admin') return true
    if (role === 'patient') return permission === 'patients.read' && String(user._id) === String(patientId)
    if (role !== 'doctor') {
      const customRole = await roles.findOne({ name: role })
      if (!customRole || !customRole.permissions.includes(permission)) return false
    }
    return Boolean(await assignments.findOne({ clinicianId: user._id, patientId }))
  }

  app.get('/api/patient-accounts', async (req, res) => {
    const role = req.user.role || 'patient'
    let query
    if (role === 'admin') query = { $or: [{ role: 'patient' }, { role: { $exists: false } }] }
    else if (role === 'patient') query = { _id: req.user._id }
    else {
      if (role !== 'doctor') {
        const customRole = await roles.findOne({ name: role })
        if (!customRole || !customRole.permissions.some((permission) => PERMISSIONS.includes(permission))) {
          return res.status(403).json({ error: 'Patient access denied.' })
        }
      }
      const assigned = await assignments.find({ clinicianId: req.user._id }).toArray()
      query = { _id: { $in: assigned.map((item) => item.patientId) }, $or: [{ role: 'patient' }, { role: { $exists: false } }] }
    }
    const result = await users.find(query, { projection: { email: 1, role: 1 } }).toArray()
    res.json({ patients: result.map(publicUser) })
  })

  app.get('/api/patients', async (req, res) => {
    const role = req.user.role || 'patient'
    let query
    if (role === 'admin') query = {}
    else if (role === 'patient') query = { patientId: req.user._id }
    else {
      if (role !== 'doctor') {
        const customRole = await roles.findOne({ name: role })
        if (!customRole || !customRole.permissions.includes('patients.read')) return res.status(403).json({ error: 'Patient access denied.' })
      }
      const assigned = await assignments.find({ clinicianId: req.user._id }).toArray()
      const activePatients = await users.find({
        _id: { $in: assigned.map((item) => item.patientId) },
        $or: [{ role: 'patient' }, { role: { $exists: false } }],
      }, { projection: { _id: 1 } }).toArray()
      query = { patientId: { $in: activePatients.map((item) => item._id) } }
    }
    const records = await patients.find(query, { projection: { _id: 0 } }).toArray()
    res.json({ patients: records })
  })

  app.put('/api/patients/:id', async (req, res) => {
    const patientId = parseId(req.params.id)
    if (!patientId) return res.status(400).json({ error: 'Invalid patient ID.' })
    if (!await canAccess(req.user, patientId, 'patients.write')) return res.status(403).json({ error: 'Patient access denied.' })
    const patient = await users.findOne({ _id: patientId })
    if (!patient || (patient.role || 'patient') !== 'patient') return res.status(404).json({ error: 'Patient account not found.' })
    const { name, age, glucose, systolicBP, diastolicBP, bmi } = req.body || {}
    const validNumber = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
      !Number.isInteger(age) || !validNumber(age, 0, 120) || !validNumber(glucose, 0, 1000) ||
      !validNumber(systolicBP, 1, 300) || !validNumber(diastolicBP, 1, 200) ||
      systolicBP <= diastolicBP || !validNumber(bmi, 1, 100)) {
      return res.status(400).json({ error: 'Enter valid clinical values and a name.' })
    }
    const record = { patientId, name: name.trim(), age, glucose, systolicBP, diastolicBP, bmi, updatedAt: new Date() }
    await patients.updateOne({ patientId }, { $set: record }, { upsert: true })
    res.json({ patient: record })
  })

  app.delete('/api/patients/:id', async (req, res) => {
    const patientId = parseId(req.params.id)
    if (!patientId) return res.status(400).json({ error: 'Invalid patient ID.' })
    if (!await canAccess(req.user, patientId, 'patients.write')) return res.status(403).json({ error: 'Patient access denied.' })
    const patient = await users.findOne({ _id: patientId })
    if (!patient || (patient.role || 'patient') !== 'patient') return res.status(404).json({ error: 'Patient account not found.' })
    const result = await patients.deleteOne({ patientId })
    if (!result.deletedCount) return res.status(404).json({ error: 'Patient record not found.' })
    res.status(204).end()
  })

  app.get('/api/admin/users', adminOnly, async (req, res) => {
    const result = await users.find({}, { projection: { email: 1, role: 1, fullName: 1, phone: 1 } }).toArray()
    res.json({ users: result.map((user) => ({
      ...publicUser(user),
      ...(user.role === 'doctor' && { fullName: user.fullName || '', phone: user.phone || '' }),
    })) })
  })

  app.get('/api/admin/roles', adminOnly, async (req, res) => {
    const result = await roles.find({}, { projection: { _id: 0 } }).toArray()
    res.json({ roles: result, permissions: PERMISSIONS })
  })

  app.post('/api/admin/roles', adminOnly, async (req, res) => {
    const { name, permissions } = req.body || {}
    if (typeof name !== 'string' || !/^[a-z][a-z0-9_-]{1,39}$/.test(name) || BUILTIN_ROLES.includes(name) ||
      !validPermissions(permissions)) {
      return res.status(400).json({ error: 'Invalid role name or permissions.' })
    }
    try {
      await roles.insertOne({ name, permissions })
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: 'Role already exists.' })
      throw error
    }
    res.status(201).json({ role: { name, permissions } })
  })

  app.put('/api/admin/roles/:name', adminOnly, async (req, res) => {
    const { permissions } = req.body || {}
    if (!validPermissions(permissions)) {
      return res.status(400).json({ error: 'Invalid permissions.' })
    }
    const result = await roles.updateOne({ name: req.params.name }, { $set: { permissions } })
    if (!result.matchedCount) return res.status(404).json({ error: 'Role not found.' })
    res.json({ role: { name: req.params.name, permissions } })
  })

  app.put('/api/admin/users/:id/role', adminOnly, async (req, res) => {
    const id = parseId(req.params.id)
    const { role } = req.body || {}
    if (!id || typeof role !== 'string' || (!BUILTIN_ROLES.includes(role) && !await roles.findOne({ name: role }))) {
      return res.status(400).json({ error: 'Invalid user ID or role.' })
    }
    if (String(id) === String(req.user._id) && role !== 'admin') return res.status(400).json({ error: 'You cannot remove your own administrator role.' })
    const existing = await users.findOne({ _id: id })
    if (!existing) return res.status(404).json({ error: 'User not found.' })
    if ((existing.role || 'patient') !== role) {
      await assignments.deleteMany({ $or: [{ patientId: id }, { clinicianId: id }] })
    }
    const result = await users.updateOne({ _id: id }, { $set: { role } })
    if (!result.matchedCount) return res.status(404).json({ error: 'User not found.' })
    res.json({ role })
  })

  app.post('/api/admin/assignments', adminOnly, async (req, res) => {
    const patientId = parseId(req.body?.patientId)
    const clinicianId = parseId(req.body?.clinicianId)
    if (!patientId || !clinicianId) return res.status(400).json({ error: 'Invalid user ID.' })
    const patient = await users.findOne({ _id: patientId })
    const clinician = await users.findOne({ _id: clinicianId })
    if (!patient || (patient.role || 'patient') !== 'patient' || !clinician ||
      (clinician.role !== 'doctor' && !await roles.findOne({ name: clinician.role }))) {
      return res.status(400).json({ error: 'Select a patient and an eligible clinician.' })
    }
    await assignments.updateOne({ patientId, clinicianId }, { $setOnInsert: { patientId, clinicianId, createdAt: new Date() } }, { upsert: true })
    res.status(201).json({ message: 'Assignment saved.' })
  })

  app.get('/api/admin/assignments', adminOnly, async (req, res) => {
    const result = await assignments.find({}, { projection: { _id: 0, patientId: 1, clinicianId: 1 } }).toArray()
    res.json({ assignments: result })
  })

  app.delete('/api/admin/assignments/:patientId/:clinicianId', adminOnly, async (req, res) => {
    const patientId = parseId(req.params.patientId)
    const clinicianId = parseId(req.params.clinicianId)
    if (!patientId || !clinicianId) return res.status(400).json({ error: 'Invalid user ID.' })
    const result = await assignments.deleteOne({ patientId, clinicianId })
    if (!result.deletedCount) return res.status(404).json({ error: 'Assignment not found.' })
    res.status(204).end()
  })

  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' })
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' })
    console.error('Authentication request failed:', error.name)
    return res.status(500).json({ error: 'Something went wrong. Please try again.' })
  })
  return app
}

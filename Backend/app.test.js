import assert from 'node:assert/strict'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import bcrypt from 'bcryptjs'
import { ObjectId } from 'mongodb'
import { createApp } from './app.js'
import { createDemoSupport } from './demo.js'

const records = { users: [], sessions: [], patients: [], assignments: [], roles: [], demo_setup: [] }
function matches(item, query) {
  return Object.entries(query).every(([key, value]) => {
    if (key === '$or') return value.some((part) => matches(item, part))
    if (value && typeof value === 'object' && !(value instanceof ObjectId) && !(value instanceof Date)) {
      if ('$gt' in value) return item[key] > value.$gt
      if ('$in' in value) return value.$in.some((entry) => String(entry) === String(item[key]))
      if ('$exists' in value) return (item[key] !== undefined) === value.$exists
    }
    return String(item[key]) === String(value)
  })
}
function createDb(data) {
  return {
    collection(name) {
      const items = data[name]
      return {
        async insertOne(document) {
          if (name === 'users' && items.some((item) => item.email === document.email)) {
            throw Object.assign(new Error('duplicate key'), { code: 11000 })
          }
          const insertedId = new ObjectId()
          items.push({ ...document, _id: insertedId })
          return { insertedId }
        },
        async findOne(query) {
          return items.find((item) => matches(item, query)) || null
        },
        find(query) {
          return { async toArray() { return items.filter((item) => matches(item, query)) } }
        },
        async updateOne(query, update, options = {}) {
          let item = items.find((entry) => matches(entry, query))
          if (!item && options.upsert) {
            item = { ...query, ...update.$setOnInsert, _id: query._id || new ObjectId() }
            items.push(item)
          }
          if (!item) return { matchedCount: 0 }
          Object.assign(item, update.$set)
          return { matchedCount: 1 }
        },
        async deleteOne(query) {
          const index = items.findIndex((item) => matches(item, query))
          if (index >= 0) items.splice(index, 1)
          return { deletedCount: index >= 0 ? 1 : 0 }
        },
        async deleteMany(query) {
          for (let index = items.length - 1; index >= 0; index--) {
            if (matches(items[index], query)) items.splice(index, 1)
          }
        },
      }
    },
  }
}
const db = createDb(records)

let server
let base
let cookie
const signup = { fullName: '  Alex Example  ', email: 'Person@Example.com', phone: '+1 555 123 4567', password: 'secure-password', confirmPassword: 'secure-password' }

before(async () => {
  server = createApp(db, { secureCookies: true, rateLimitMax: 100 }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => new Promise((resolve) => server.close(resolve)))

function request(path, { method = 'POST', body, session } = {}) {
  return fetch(`${base}/api/auth/${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Cookie: session } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

test('signup validates fields and matching passwords', async () => {
  for (const body of [
    { ...signup, fullName: undefined },
    { ...signup, fullName: '   ' },
    { ...signup, fullName: 'A'.repeat(101) },
    { ...signup, fullName: 'Alex\nExample' },
    { ...signup, email: 'bad' },
    { ...signup, phone: 'no' },
    { ...signup, password: 'short', confirmPassword: 'short' },
    { ...signup, confirmPassword: 'different' },
    { ...signup, password: '😀'.repeat(19), confirmPassword: '😀'.repeat(19) },
  ]) {
    const response = await request('signup', { body })
    assert.equal(response.status, 400)
  }
  assert.equal(records.users.length, 0)
})

test('signup hashes passwords, normalizes email, and creates a secure session', async () => {
  const response = await request('signup', { body: signup })
  assert.equal(response.status, 201)
  assert.deepEqual(await response.json(), { user: { id: String(records.users[0]._id), email: 'person@example.com', role: 'patient', fullName: 'Alex Example' } })
  const stored = records.users[0]
  assert.equal(stored.fullName, 'Alex Example')
  assert.notEqual(stored.passwordHash, signup.password)
  assert.equal(await bcrypt.compare(signup.password, stored.passwordHash), true)
  assert.equal(stored.password, undefined)
  const header = response.headers.get('set-cookie')
  assert.match(header, /HttpOnly/i)
  assert.match(header, /Secure/i)
  assert.match(header, /SameSite=Strict/i)
  cookie = header.split(';')[0]
  assert.notEqual(records.sessions[0].tokenHash, cookie.split('=')[1])
})

test('duplicate email is rejected regardless of case', async () => {
  const response = await request('signup', { body: { ...signup, email: 'PERSON@example.com' } })
  assert.equal(response.status, 409)
  assert.equal(records.users.length, 1)
})

test('session lookup and logout work', async () => {
  let response = await request('me', { method: 'GET', session: cookie })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { user: { id: String(records.users[0]._id), email: 'person@example.com', role: 'patient', fullName: 'Alex Example' } })
  response = await request('logout', { session: cookie })
  assert.equal(response.status, 204)
  response = await request('me', { method: 'GET', session: cookie })
  assert.equal(response.status, 401)
})

test('login rejects incorrect credentials and accepts the correct password', async () => {
  let response = await request('login', { body: { email: signup.email, password: 'incorrect' } })
  assert.equal(response.status, 401)
  response = await request('login', { body: { email: 'missing@example.com', password: signup.password } })
  assert.equal(response.status, 401)
  response = await request('login', { body: { email: signup.email, password: signup.password } })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).user.fullName, 'Alex Example')
  const loginCookie = response.headers.get('set-cookie').split(';')[0]
  response = await request('me', { method: 'GET', session: loginCookie })
  assert.equal(response.status, 200)
  records.sessions[0].expiresAt = new Date(0)
  response = await request('me', { method: 'GET', session: loginCookie })
  assert.equal(response.status, 401)
})

test('existing accounts can log in and add a name to their profile', async () => {
  const user = records.users[0]
  const fullName = user.fullName
  delete user.fullName
  try {
    let response = await request('login', { body: { email: signup.email, password: signup.password } })
    assert.equal(response.status, 200)
    assert.equal((await response.json()).user.fullName, '')
    const session = response.headers.get('set-cookie').split(';')[0]
    response = await request('me', { method: 'GET', session })
    assert.equal((await response.json()).user.fullName, '')
    async function updateName(name, authenticated = true) {
      return fetch(`${base}/api/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(authenticated ? { Cookie: session } : {}) },
        body: JSON.stringify({ fullName: name }),
      })
    }
    assert.equal((await updateName('New Name', false)).status, 401)
    assert.equal((await updateName('   ')).status, 400)
    assert.equal((await updateName('N'.repeat(101))).status, 400)
    response = await updateName('  New Name  ')
    assert.equal(response.status, 200)
    assert.equal((await response.json()).user.fullName, 'New Name')
    response = await request('me', { method: 'GET', session })
    assert.equal((await response.json()).user.fullName, 'New Name')
    response = await request('login', { body: { email: signup.email, password: signup.password } })
    assert.equal((await response.json()).user.fullName, 'New Name')
  } finally {
    user.fullName = fullName
  }
})

test('role and patient authorization are enforced independently of the UI', async () => {
  async function call(path, { method = 'GET', body, session } = {}) {
    return fetch(`${base}/api${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Cookie: session } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })


  }
  async function register(email, role) {
    const response = await request('signup', { body: { ...signup, email, role } })
    assert.equal(response.status, 201)
    return { user: (await response.json()).user, cookie: response.headers.get('set-cookie').split(';')[0] }
  }

  assert.equal((await request('signup', { body: { ...signup, email: 'admin@example.com', role: 'admin' } })).status, 400)
  assert.equal((await call('/patients')).status, 401)
  const patient = await register('patient2@example.com', 'patient')
  const otherPatient = await register('patient3@example.com', 'patient')
  const doctor = await register('doctor@example.com', 'doctor')
  const admin = await register('admin@example.com', 'patient')
  records.users.find((item) => String(item._id) === admin.user.id).role = 'admin'
  for (const [email, role] of [['patient2@example.com', 'patient'], ['doctor@example.com', 'doctor'], ['admin@example.com', 'admin']]) {
    const login = await request('login', { body: { email, password: signup.password } })
    assert.equal(login.status, 200)
    assert.equal((await login.json()).user.role, role)
    assert.equal((await call('/access', { session: login.headers.get('set-cookie').split(';')[0] })).status, 200)
  }
  const record = { name: 'Test Patient', age: 40, glucose: 100, systolicBP: 120, diastolicBP: 80, bmi: 25 }
  let response = await call('/access', { session: patient.cookie })
  assert.deepEqual((await response.json()).permissions, ['patients.read'])
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'PUT', session: patient.cookie, body: record })).status, 403)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'DELETE', session: patient.cookie })).status, 403)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'PUT', session: otherPatient.cookie, body: record })).status, 403)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'PUT', session: doctor.cookie, body: record })).status, 403)
  assert.equal((await call('/admin/users', { session: doctor.cookie })).status, 403)
  assert.equal((await call('/admin/users', { session: patient.cookie })).status, 403)
  const adminUsers = (await (await call('/admin/users', { session: admin.cookie })).json()).users
  assert.deepEqual(adminUsers.find((item) => item.id === doctor.user.id), {
    id: doctor.user.id, email: 'doctor@example.com', role: 'doctor', fullName: 'Alex Example', phone: signup.phone,
  })
  assert.deepEqual(adminUsers.find((item) => item.id === patient.user.id), {
    id: patient.user.id, email: 'patient2@example.com', role: 'patient',
  })
  assert.equal((await call('/admin/assignments', { method: 'POST', session: doctor.cookie, body: { patientId: patient.user.id, clinicianId: doctor.user.id } })).status, 403)
  assert.equal((await call('/admin/assignments', { method: 'POST', session: admin.cookie, body: { patientId: patient.user.id, clinicianId: doctor.user.id } })).status, 201)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'PUT', session: doctor.cookie, body: record })).status, 200)
  assert.equal((await call(`/patients/${otherPatient.user.id}`, { method: 'PUT', session: admin.cookie, body: record })).status, 200)
  response = await call('/patients', { session: patient.cookie })
  const patientRecords = (await response.json()).patients
  assert.equal(patientRecords.length, 1)
  assert.equal(patientRecords[0].patientId, patient.user.id)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'PUT', session: patient.cookie, body: record })).status, 403)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'DELETE', session: patient.cookie })).status, 403)
  const legacyPatient = records.users.find((item) => String(item._id) === patient.user.id)
  delete legacyPatient.role
  assert.deepEqual((await (await call('/access', { session: patient.cookie })).json()).permissions, ['patients.read'])
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'PUT', session: patient.cookie, body: record })).status, 403)
  legacyPatient.role = 'patient'
  response = await call('/patients', { session: doctor.cookie })
  assert.equal((await response.json()).patients.length, 1)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'PUT', session: doctor.cookie, body: { ...record, systolicBP: 70 } })).status, 400)
  assert.equal((await call(`/patients/${otherPatient.user.id}`, { method: 'PUT', session: doctor.cookie, body: record })).status, 403)

  response = await call('/admin/roles', { method: 'POST', session: admin.cookie, body: { name: 'reviewer', permissions: ['patients.read'] } })
  assert.equal(response.status, 201)
  assert.equal((await call('/admin/roles', { method: 'POST', session: admin.cookie, body: { name: 'badrole', permissions: ['patients.write'] } })).status, 400)
  assert.equal((await call(`/admin/users/${doctor.user.id}/role`, { method: 'PUT', session: admin.cookie, body: { role: 'reviewer' } })).status, 200)
  assert.equal((await call('/patients', { session: doctor.cookie }).then((result) => result.json())).patients.length, 0)
  assert.equal((await call('/admin/assignments', { method: 'POST', session: admin.cookie, body: { patientId: patient.user.id, clinicianId: doctor.user.id } })).status, 201)
  assert.equal((await call('/patients', { session: doctor.cookie }).then((result) => result.json())).patients.length, 1)
  assert.equal((await call(`/patients/${patient.user.id}`, { method: 'DELETE', session: doctor.cookie })).status, 403)
  assert.equal((await call('/admin/assignments/' + patient.user.id + '/' + doctor.user.id, { method: 'DELETE', session: admin.cookie })).status, 204)
  assert.equal((await call('/patients', { session: doctor.cookie }).then((result) => result.json())).patients.length, 0)
})


test('demo signup requires the setup code and creates isolated assignments in either order', async () => {
  const data = { users: [], sessions: [], patients: [], assignments: [], roles: [], demo_setup: [] }
  const demoCode = 'test-demo-code-not-a-real-secret-12345'
  const demoServer = createApp(createDb(data), { demoSetupCode: demoCode, rateLimitMax: 100 }).listen(0, '127.0.0.1')
  await once(demoServer, 'listening')
  const demoBase = `http://127.0.0.1:${demoServer.address().port}`
  async function call(path, { method = 'GET', body, session } = {}) {
    return fetch(`${demoBase}/api${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Cookie: session } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  }
  async function register(email, role) {
    const response = await call('/auth/signup', { method: 'POST', body: { ...signup, email, role, demoCode } })
    assert.equal(response.status, 201)
    return { user: (await response.json()).user, cookie: response.headers.get('set-cookie').split(';')[0] }
  }
  try {
    for (const demoCodeAttempt of [undefined, 'wrong']) {
      const response = await call('/auth/signup', { method: 'POST', body: { ...signup, email: 'Raamish16@hospital.com', demoCode: demoCodeAttempt } })
      assert.equal(response.status, 403)
    }
    assert.equal((await call('/auth/signup', { method: 'POST', body: { ...signup, email: 'dr.rms@hospital.com', role: 'patient', demoCode } })).status, 403)
    assert.equal(data.users.length, 0)
    const patient1 = await register('patient1@hospital.com', 'patient')
    const doctor1 = await register('dr.rms@hospital.com', 'doctor')
    const doctor2 = await register('dr.nra@hospital.com', 'doctor')
    const patient2 = await register('patient2@hospital.com', 'patient')
    const admin = await register('Raamish16@hospital.com', 'patient')
    assert.equal(admin.user.role, 'admin')
    assert.equal(data.patients.length, 2)
    assert.equal(data.assignments.length, 2)
    for (const [doctor, patient] of [[doctor1, patient1], [doctor2, patient2]]) {
      const response = await call('/patients', { session: doctor.cookie })
      const accessible = (await response.json()).patients
      assert.equal(accessible.length, 1)
      assert.equal(accessible[0].patientId, patient.user.id)
      assert.equal(accessible[0].demo, true)
      assert.equal((await call(`/patients/${doctor === doctor1 ? patient2.user.id : patient1.user.id}`, { method: 'DELETE', session: doctor.cookie })).status, 403)
      const patientRecords = await call('/patients', { session: patient.cookie })
      assert.equal((await patientRecords.json()).patients[0].patientId, patient.user.id)
    }
    assert.equal((await (await call('/admin/users', { session: admin.cookie })).json()).users.length, 5)
    assert.equal((await (await call('/patients', { session: admin.cookie })).json()).patients.length, 2)
    const record = { name: 'Changed Demo', age: 40, glucose: 100, systolicBP: 120, diastolicBP: 80, bmi: 25 }
    assert.equal((await call(`/patients/${patient1.user.id}`, { method: 'PUT', session: doctor1.cookie, body: record })).status, 200)
    assert.equal((await call(`/admin/assignments/${patient1.user.id}/${doctor1.user.id}`, { method: 'DELETE', session: admin.cookie })).status, 204)
    assert.equal((await call('/auth/me', { session: doctor1.cookie })).status, 200)
    assert.equal(data.patients.find((item) => String(item.patientId) === patient1.user.id).name, 'Changed Demo')
    assert.equal(data.assignments.length, 1)
    assert.equal((await call(`/patients/${patient1.user.id}`, { method: 'DELETE', session: admin.cookie })).status, 204)
    assert.equal((await call('/auth/me', { session: patient1.cookie })).status, 200)
    assert.equal(data.patients.length, 1)
  } finally {
    await new Promise((resolve) => demoServer.close(resolve))
  }
})

test('demo setup preserves existing records and reports conflicting roles', async () => {
  const doctorId = new ObjectId()
  const patientId = new ObjectId()
  const data = {
    users: [{ _id: doctorId, email: 'dr.rms@hospital.com', role: 'patient' }, { _id: patientId, email: 'patient1@hospital.com', role: 'patient' }],
    sessions: [], patients: [{ patientId, name: 'Existing record' }], assignments: [], roles: [], demo_setup: [],
  }
  const demo = createDemoSupport(createDb(data), 'test-demo-code-not-a-real-secret-12345')
  assert.match(await demo.sync(data.users[1]), /doctor account has a different role/)
  assert.equal(data.patients[0].name, 'Existing record')
  assert.equal(data.patients.length, 1)
  assert.equal(data.assignments.length, 0)
  assert.equal(data.users[0].role, 'patient')
  data.users[0].role = 'doctor'
  assert.equal(await demo.sync(data.users[0]), '')
  assert.equal(data.assignments.length, 1)
  assert.equal(data.patients[0].name, 'Existing record')
  assert.match(await demo.sync({ email: 'raamish16@hospital.com', role: 'patient' }), /not an administrator/)
})

test('ordinary signup does not grant demo privileges when demo mode is disabled', async () => {
  const response = await request('signup', { body: { ...signup, email: 'Raamish16@hospital.com', demoCode: 'test-demo-code-not-a-real-secret-12345' } })
  assert.equal(response.status, 201)
  assert.equal((await response.json()).user.role, 'patient')
  assert.equal(records.patients.some((record) => record.demo), false)
})

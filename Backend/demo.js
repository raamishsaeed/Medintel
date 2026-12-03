import { createHash, timingSafeEqual } from 'node:crypto'

const pairs = [
  {
    key: 'one',
    doctor: 'dr.rms@hospital.com',
    patient: 'patient1@hospital.com',
    record: { name: 'Demo Patient One', age: 42, glucose: 105, systolicBP: 120, diastolicBP: 80, bmi: 24.5 },
  },
  {
    key: 'two',
    doctor: 'dr.nra@hospital.com',
    patient: 'patient2@hospital.com',
    record: { name: 'Demo Patient Two', age: 55, glucose: 115, systolicBP: 130, diastolicBP: 85, bmi: 27 },
  },
]
const adminEmail = 'raamish16@hospital.com'

export function createDemoSupport(db, setupCode) {
  const users = db.collection('users')
  const patients = db.collection('patients')
  const assignments = db.collection('assignments')
  const markers = db.collection('demo_setup')
  const codeHash = createHash('sha256').update(setupCode).digest()

  function signupRole(email, role, code) {
    const pair = pairs.find((item) => item.doctor === email || item.patient === email)
    if (!pair && email !== adminEmail) return { role }
    if (typeof code !== 'string' || code.length > 128 ||
      !timingSafeEqual(codeHash, createHash('sha256').update(code).digest())) {
      return { error: 'A valid demo setup code is required for this account.' }
    }
    const expectedRole = email === adminEmail ? 'patient' : pair.doctor === email ? 'doctor' : 'patient'
    if (role !== expectedRole) return { error: `Select the ${expectedRole} account type for this demo account.` }
    return { role: email === adminEmail ? 'admin' : role }
  }

  async function insertIfMissing(collection, query, document) {
    try {
      await collection.updateOne(query, { $setOnInsert: document }, { upsert: true })
    } catch (error) {
      if (error.code !== 11000 || !await collection.findOne(query)) throw error
    }
  }

  async function markOnce(key, action) {
    if (await markers.findOne({ _id: key })) return
    await action()
    await insertIfMissing(markers, { _id: key }, { createdAt: new Date() })
  }

  async function sync(user) {
    if (user.email === adminEmail) {
      return user.role === 'admin' ? '' : 'Demo setup: this existing account is not an administrator. Its role was not changed.'
    }
    const pair = pairs.find((item) => item.doctor === user.email || item.patient === user.email)
    if (!pair) return ''
    const [doctor, patient] = await Promise.all([
      users.findOne({ email: pair.doctor }),
      users.findOne({ email: pair.patient }),
    ])
    if (patient && (patient.role || 'patient') !== 'patient') {
      return 'Demo setup: the patient account has a different role. Existing roles were not changed.'
    }
    if (patient) {
      await markOnce(`record:${pair.key}`, () => insertIfMissing(patients,
        { patientId: patient._id },
        { patientId: patient._id, ...pair.record, demo: true, updatedAt: new Date() },
      ))
    }
    if (doctor && doctor.role !== 'doctor') {
      return 'Demo setup: the doctor account has a different role. Existing roles were not changed.'
    }
    if (doctor && patient) {
      await markOnce(`assignment:${pair.key}`, () => insertIfMissing(assignments,
        { patientId: patient._id, clinicianId: doctor._id },
        { patientId: patient._id, clinicianId: doctor._id, createdAt: new Date() },
      ))
    }
    return ''
  }

  return { signupRole, sync }
}

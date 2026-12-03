import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { MongoClient } from 'mongodb'
import { createApp } from './app.js'

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true })

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is required in the project root .env file.')
  process.exit(1)
}

const demoEnabled = process.env.DEMO_MODE === 'true'
if (demoEnabled && (process.env.NODE_ENV === 'production' ||
  !process.env.MONGODB_DB_NAME?.endsWith('_demo') ||
  !process.env.DEMO_SETUP_CODE || process.env.DEMO_SETUP_CODE.length < 32 || process.env.DEMO_SETUP_CODE.length > 128)) {
  console.error('Demo mode requires a non-production environment, a database name ending in _demo, and a private setup code of 32 to 128 characters.')
  process.exit(1)
}

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
try {
  await client.connect()
  const db = client.db(process.env.MONGODB_DB_NAME || 'medintel')
  await db.collection('users').createIndex({ email: 1 }, { unique: true })
  await db.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true })
  await db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await db.collection('patients').createIndex({ patientId: 1 }, { unique: true })
  await db.collection('roles').createIndex({ name: 1 }, { unique: true })
  await db.collection('assignments').createIndex({ patientId: 1, clinicianId: 1 }, { unique: true })
  await db.collection('assignments').createIndex({ clinicianId: 1 })
  const port = Number(process.env.PORT || 3001)
  const app = createApp(db, { secureCookies: process.env.NODE_ENV === 'production', demoSetupCode: demoEnabled ? process.env.DEMO_SETUP_CODE : undefined })
  const host = demoEnabled ? '127.0.0.1' : undefined
  const server = app.listen(port, host, () => console.log(`Authentication server listening on port ${port}${demoEnabled ? ' (demo mode, localhost only)' : ''}`))
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      server.close(async () => {
        await client.close()
        process.exit(0)
      })
    })
  }
} catch (error) {
  console.error('Could not start authentication server or connect to MongoDB:', error.name, error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[redacted]'))
  await client.close()
  process.exit(1)
}

import { serve } from '@hono/node-server'
import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from './app.ts'
import { openDb } from './db/index.ts'
import { prepareSetup } from './setup.ts'
import { createPusher } from './push/service.ts'
import { startReminders } from './push/reminders.ts'

const port = Number(process.env.HM_PORT ?? 8790)
const hostname = process.env.HM_HOST ?? '127.0.0.1'
const dataDir = process.env.HM_DATA_DIR ?? './data'

mkdirSync(dataDir, { recursive: true })
// i dati li legge solo chi fa girare il server
chmodSync(dataDir, 0o700)
const db = openDb(join(dataDir, 'hearthmint.db'))
const staticDir = process.env.HM_STATIC_DIR
const pusher = createPusher(db)
const app = createApp({ db, staticDir, pusher })
startReminders(db, pusher)

const setupToken = prepareSetup(db)
if (setupToken) {
  console.log(`\nFirst run. Setup token:\n\n    ${setupToken}\n\nor open /?setup=${setupToken}\n`)
}

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`hearthmint listening on http://${hostname}:${info.port}`)
})

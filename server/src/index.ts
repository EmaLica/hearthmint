import { serve } from '@hono/node-server'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from './app.ts'
import { openDb } from './db/index.ts'
import { prepareSetup } from './setup.ts'

const port = Number(process.env.HM_PORT ?? 8790)
const hostname = process.env.HM_HOST ?? '127.0.0.1'
const dataDir = process.env.HM_DATA_DIR ?? './data'

mkdirSync(dataDir, { recursive: true })
const db = openDb(join(dataDir, 'hearthmint.db'))
const app = createApp({ db })

const setupToken = prepareSetup(db)
if (setupToken) {
  console.log(`\nFirst run: open the app and use this setup token\n\n    ${setupToken}\n`)
}

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`hearthmint listening on http://${hostname}:${info.port}`)
})

import { serve } from '@hono/node-server'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from './app.ts'

const port = Number(process.env.HM_PORT ?? 8790)
const hostname = process.env.HM_HOST ?? '127.0.0.1'

const app = createApp({ db: new DatabaseSync(':memory:') })

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`hearthmint listening on http://${hostname}:${info.port}`)
})

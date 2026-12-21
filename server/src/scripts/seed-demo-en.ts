import type { DB } from '../db/index.ts'
import { defaults } from '../categories/defaults.ts'

const accounts: Record<string, string> = {
  Contanti: 'Cash',
  'Risparmi di casa': 'Family savings',
  'Spese di casa': 'House spending',
  Salvadanaio: 'Piggy bank',
  'Carta prepagata': 'Prepaid card',
}

const names: Record<string, string> = {
  'Portatile nuovo': 'New laptop',
  'Divano nuovo': 'New sofa',
  'Vacanze in Sardegna': 'Sardinia holiday',
  'Bollo auto': 'Car tax',
  TARI: 'Waste tax',
  'Assicurazione auto': 'Car insurance',
  'IMU seconda rata': 'Property tax, second instalment',
  'Revisione Panda': 'Panda inspection',
  'Abbonamento palestra Sara': 'Sara gym membership',
  'Rata università Luca': 'Luca university fee',
  'Assicurazione moto': 'Motorbike insurance',
  'Corso di inglese': 'English course',
  Appartamento: 'Flat',
  Mutuo: 'Mortgage',
  'Fondo pensione': 'Pension fund',
  'Casa Rossi': 'Rossi household',
}

const notes: Record<string, string> = {
  'Quota casa': 'House share',
  'Pane e latte': 'Bread and milk',
  'Gita di classe': 'School trip',
  'Libri università': 'University books',
  'Portatile nuovo': 'New laptop',
  Luce: 'Electricity',
  Acqua: 'Water',
  Idraulico: 'Plumber',
  Brico: 'Hardware store',
}

function rename(db: DB, table: string, column: string, map: Record<string, string>) {
  const stmt = db.prepare(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`)
  for (const [from, to] of Object.entries(map)) stmt.run(to, from)
}

// il demo è scritto in italiano: per gli screenshot in inglese traduce i nomi dopo il seed
export function translateDemo(db: DB) {
  rename(db, 'categories', 'name', Object.fromEntries(defaults.map((d) => [d.it, d.en])))
  rename(db, 'accounts', 'name', accounts)
  rename(db, 'household', 'name', names)
  for (const table of ['goals', 'deadlines', 'personal_payments', 'assets']) rename(db, table, 'name', names)
  rename(db, 'transactions', 'note', { ...notes, ...names })
  rename(db, 'money_requests', 'reason', notes)
  db.exec(`UPDATE household SET locale = 'en'; UPDATE users SET locale = 'en'`)
}

// Evento de DÍA para la presentación: "DEMO · Daylight Festival".
//  - Organizador: organizador.demo@rave.com (Aurora Nights).
//  - Al aire libre en South Bank, de 10:00 a 19:00 del día indicado.
//  - Early Bird y First Release agotadas, se vende Final Release.
//  - raver.demo@rave.com NO tiene ticket (para comprarlo en vivo).
//  - raver2.demo@rave.com ya tiene un ticket válido (respaldo para el escáner).
//  - Si se ejecuta con las puertas ya abiertas (desde 2 h antes), algunos asistentes
//    aparecen con check-in hecho; si se ejecuta antes, nadie ha entrado todavía.
// Idempotente: borra lo que creó antes (marcado `dayDemo: true`) y lo recrea.
//
//   node scripts/create-day-demo.mjs                 (mañana a las 10:00)
//   node scripts/create-day-demo.mjs 2026-12-14 10:00
//   node scripts/create-day-demo.mjs --practice      (copia "PRÁCTICA", empieza ya)
//   node scripts/create-day-demo.mjs --practice-clean (borra la copia de práctica)
//
// La práctica usa su propia marca (`practiceDemo`), así que crearla o borrarla
// nunca toca el evento de la presentación, y al revés.
//
// El escáner acepta tickets desde 2 h antes del inicio hasta el final.
//
import { readFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

const KEY = new URL('../rave-platform-firebase-adminsdk-fbsvc-e51b46af1f.json', import.meta.url)
initializeApp({ credential: cert(JSON.parse(readFileSync(KEY))) })
const auth = getAuth()
const db = getFirestore()

const DAY = 86400000, HOUR = 3600000, MIN = 60000
const genId = () => Date.now().toString(36) + Math.random().toString(36).substring(2, 11)
const qr = () => `RAVE-${Date.now()}-${Math.random().toString(36).substring(2, 10).toUpperCase()}`
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const between = (lo, hi) => lo + Math.random() * (hi - lo)
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

const PRACTICE = process.argv.includes('--practice') || process.argv.includes('--practice-clean')
const CLEAN_ONLY = process.argv.includes('--practice-clean')
const MARK = PRACTICE ? 'practiceDemo' : 'dayDemo'
const FLAGS = { thesisDemo: true, [MARK]: true }
const TITLE = PRACTICE ? 'PRÁCTICA · Daylight Festival' : 'DEMO · Daylight Festival'

// Fecha y hora de inicio (hora local de este equipo). La práctica empieza en el
// próximo cuarto de hora, igual que el evento real empieza a la hora de presentar.
let start
if (PRACTICE) {
  start = new Date(Date.now() + 15 * MIN)
  start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0)
} else {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const dateArg = args[0] || ymd(new Date(Date.now() + DAY))
  const [sh, sm] = (args[1] || '10:00').split(':').map((n) => parseInt(n, 10) || 0)
  start = new Date(`${dateArg}T00:00:00`); start.setHours(sh, sm, 0, 0)
}
const DURATION = 9
const at = (offMin) => hm(new Date(start.getTime() + offMin * MIN))

// Venue al aire libre (coordenadas 0-100).
const VENUE = {
  kind: 'festival', layout: 'outdoor', setting: 'Al aire libre · escenario principal, domo house y zona de sombra',
  zones: [
    { id: 'stage', label: 'Main Stage', type: 'stage', x: 30, y: 4, w: 40, h: 10 },
    { id: 'lawn', label: 'Pista al aire libre', type: 'floor', x: 18, y: 17, w: 64, h: 33 },
    { id: 'dome', label: 'Domo · House', type: 'floor', x: 55, y: 58, w: 38, h: 22 },
    { id: 'shade', label: 'Zona de sombra · Chill', type: 'quiet', x: 6, y: 58, w: 36, h: 22 },
  ],
  services: [
    { id: 'gate', type: 'entrance', label: 'Entrada', x: 50, y: 94, accessible: true, walkMin: 0 },
    { id: 'exitE', type: 'exit', label: 'Salida de emergencia (Este)', x: 88, y: 94, accessible: true, walkMin: 3 },
    { id: 'exitW', type: 'exit', label: 'Salida de emergencia (Oeste)', x: 12, y: 94, walkMin: 3 },
    { id: 'barE', type: 'bar', label: 'Bar (Este)', x: 89, y: 22, walkMin: 2 },
    { id: 'barW', type: 'bar', label: 'Bar (Oeste)', x: 11, y: 22, walkMin: 2 },
    { id: 'waterE', type: 'water', label: 'Agua gratis (Este)', x: 89, y: 38, walkMin: 2 },
    { id: 'waterW', type: 'water', label: 'Agua gratis (Oeste)', x: 11, y: 38, walkMin: 2 },
    { id: 'aid', type: 'firstaid', label: 'First Aid', x: 50, y: 54, accessible: true, walkMin: 2 },
    { id: 'toiletE', type: 'toilet', label: 'Baños (Este)', x: 90, y: 84, accessible: true, walkMin: 3 },
    { id: 'toiletW', type: 'toilet', label: 'Baños (Oeste)', x: 24, y: 86, walkMin: 3 },
    { id: 'rest', type: 'rest', label: 'Carpa de respiro', x: 22, y: 53, accessible: true, walkMin: 3 },
    { id: 'smoke', type: 'smoking', label: 'Zona de fumadores', x: 72, y: 88, walkMin: 3 },
  ],
  knowBeforeYouGo: [
    'Trae bloqueador solar, gorra y lentes de sol',
    'Agua potable gratis: trae tu botella reutilizable',
    'Hay sombra y carpa de respiro junto a la zona chill',
    'Trae documento de identidad (evento +18)',
  ],
}

const TIERS = [
  { name: 'Early Bird', price: 25, qty: 20 },
  { name: 'First Release', price: 35, qty: 30 },
  { name: 'Final Release', price: 45, qty: 30 },
]
const SOLD = { 'Early Bird': 20, 'First Release': 30, 'Final Release': 8 }

async function uidOf(email) {
  try { return (await auth.getUserByEmail(email)).uid } catch { throw new Error(`No existe la cuenta ${email}. Ejecuta antes scripts/create-thesis-demo.mjs`) }
}

async function deleteWhere(col, field, value) {
  const snap = await db.collection(col).where(field, '==', value).get()
  for (let i = 0; i < snap.docs.length; i += 400) {
    const b = db.batch(); snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit()
  }
}

async function run() {
  // Limpieza de una ejecución anterior.
  const old = await db.collection('events').where(MARK, '==', true).get()
  for (const ev of old.docs) {
    for (const col of ['tickets', 'reviews', 'going', 'subscriptions', 'notifications']) await deleteWhere(col, 'eventId', ev.id)
    await ev.ref.delete()
  }
  if (CLEAN_ONLY) { console.log(`Borrado: ${old.size} evento(s) de práctica.`); process.exit(0) }

  const now = Date.now()
  const [orgUid, raverUid, raver2Uid] = await Promise.all([
    uidOf('organizador.demo@rave.com'), uidOf('raver.demo@rave.com'), uidOf('raver2.demo@rave.com'),
  ])

  const id = genId()
  const event = {
    id, title: TITLE, organizerId: orgUid, status: 'active',
    description: 'Un festival de día junto al río: house y melodic techno al sol, de la mañana al atardecer. Escenario principal al aire libre, un domo de house, zona de sombra para descansar y agua gratis en todo el recinto. Entrada digital con código QR, solo mayores de 18.',
    genre: 'House', city: 'Brisbane', location: 'South Bank Parklands', address: 'Clem Jones Promenade, South Brisbane',
    date: ymd(start), time: hm(start), duration: DURATION, minAge: 18,
    price: 45, pricingMode: 'tiers', tiers: TIERS, capacity: 80,
    imageUrl: 'https://images.unsplash.com/photo-1582711012124-a56cf82307a0?w=1200&q=80', imagePos: 50,
    lineup: [
      { name: 'RÜFÜS DU SOL', time: at(450) },
      { name: 'Tale Of Us', time: at(360) },
      { name: 'Amelie Lens', time: at(240) },
      { name: 'Monolink', time: at(120) },
      { name: 'Ben Böhmer', time: at(0) },
    ],
    venue: VENUE, venueAuthored: true, venueVersion: 5,
    ticketsSold: 58, tierSold: SOLD, createdAt: new Date(now - 30 * DAY).toISOString(), ...FLAGS,
  }

  // Compradores: usuarios existentes (sin los dos ravers de la demo).
  const users = (await db.collection('users').where('role', '==', 'user').get()).docs
    .map((d) => d.data()).filter((u) => u.id !== raverUid && u.id !== raver2Uid)
  const buyers = shuffle(users)
  if (buyers.length < 57) throw new Error(`Faltan usuarios: hay ${buyers.length}, se necesitan 57`)

  const ops = []
  const set = (col, docId, data) => ops.push([db.collection(col).doc(docId), data])
  set('events', id, event)

  // Check-ins ya hechos: entre la apertura de puertas (inicio − 2 h) y el inicio.
  const doorsOpen = start.getTime() - 2 * HOUR
  let i = 0, checkedIn = 0, raver2Ticket = null
  for (const tier of TIERS) {
    const [lo, hi] = tier.name === 'Early Bird' ? [22, 30] : tier.name === 'First Release' ? [6, 20] : [0.5, 5]
    for (let k = 0; k < SOLD[tier.name]; k++) {
      const isBackup = tier.name === 'Final Release' && k === 0
      const owner = isBackup ? { id: raver2Uid } : buyers[i++]
      // Solo check-ins que ya ocurrieron: nunca una hora de ingreso en el futuro.
      const usedMs = doorsOpen + between(10, 115) * MIN
      const used = !isBackup && checkedIn < 22 && Math.random() < 0.45 && usedMs < now
      const tid = genId()
      const t = {
        id: tid, eventId: id, userId: owner.id, tierName: tier.name, pricePaid: tier.price,
        purchaseDate: new Date(Math.min(now, doorsOpen) - between(lo, hi) * DAY).toISOString(),
        status: used ? 'used' : 'valid', qrCode: qr(), ...FLAGS,
      }
      if (used) { t.usedAt = new Date(usedMs).toISOString(); checkedIn++ }
      set('tickets', tid, t)
      if (isBackup) raver2Ticket = t
      if (Math.random() < 0.8 || isBackup) { const gid = genId(); set('going', gid, { id: gid, userId: owner.id, eventId: id, ...FLAGS }) }
    }
  }
  // El raver principal lo sigue (suscripción + recordatorio) pero no tiene ticket.
  const sid = genId()
  set('subscriptions', sid, { id: sid, userId: raverUid, eventId: id, createdAt: new Date(now - 3 * DAY).toISOString(), reminded: true, ...FLAGS })
  const nid = genId()
  set('notifications', nid, {
    id: nid, userId: raverUid, eventId: id, type: 'reminder', read: false, image: event.imageUrl,
    title: `Se acerca: ${event.title}`, message: `${event.title} es ${ymd(start) === ymd(new Date()) ? 'hoy' : 'mañana'} a las ${event.time}. Quedan entradas de Final Release.`,
    createdAt: new Date(now - 30 * MIN).toISOString(), ...FLAGS,
  })

  for (let j = 0; j < ops.length; j += 400) {
    const b = db.batch(); ops.slice(j, j + 400).forEach(([ref, data]) => b.set(ref, data)); await b.commit()
  }

  const end = new Date(start.getTime() + DURATION * HOUR)
  console.log(`\nListo: "${event.title}"  ${event.date} ${event.time}–${hm(end)}  (${event.location})`)
  console.log(`Escáner habilitado desde las ${hm(new Date(doorsOpen))} hasta las ${hm(end)}`)
  console.log(`Vendidos 58/80 · Early Bird y First Release agotadas · Final Release 8/30 · ${checkedIn} check-ins antes del inicio`)
  console.log('Raver:     raver.demo@rave.com  (sin ticket, para comprar en vivo)')
  console.log(`Respaldo:  raver2.demo@rave.com  · ticket válido: ${raver2Ticket.qrCode}`)
  console.log('Organizador: organizador.demo@rave.com')
  process.exit(0)
}
run().catch((e) => { console.error(e.message || e); process.exit(1) })

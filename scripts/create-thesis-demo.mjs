// Prepara los datos de la sustentación con aspecto de plataforma en uso real:
//  - Raver con perfil completo: preferencias de comodidad, artistas guardados,
//    historial de eventos a los que asistió, reseñas, suscripciones y notificaciones.
//  - Organizador "Aurora Nights" con marca y dos eventos pasados con reseñas.
//  - "Valley Techno Night" (hoy 21:00): Early Bird y First Release agotadas, se vende
//    Final Release. El raver NO tiene ticket, para comprarlo en la demo.
//  - Segundo raver (respaldo): ya tiene un ticket válido de "Valley Techno Night".
// Idempotente: borra lo que creó antes (todo lo marcado `thesisDemo: true`) y lo recrea.
//
//   node scripts/create-thesis-demo.mjs          (evento hoy a las 21:00)
//   node scripts/create-thesis-demo.mjs 20:30    (evento hoy a la hora indicada)
//   node scripts/create-thesis-demo.mjs +120     (evento dentro de 120 minutos)
//
// El escáner acepta tickets desde 2 h antes del inicio hasta el final (6 h).
//
import { readFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

const KEY = new URL('../rave-platform-firebase-adminsdk-fbsvc-e51b46af1f.json', import.meta.url)
initializeApp({ credential: cert(JSON.parse(readFileSync(KEY))) })
const auth = getAuth()
const db = getFirestore()

// La contraseña nunca va en el código (el repositorio es público).
// Para fijarla o cambiarla:  DEMO_PASSWORD='...' node scripts/create-thesis-demo.mjs
// Sin DEMO_PASSWORD, las cuentas que ya existen conservan su contraseña.
const PASSWORD = process.env.DEMO_PASSWORD || null
const DAY = 86400000
const MIN = 60000
const HOUR = 3600000
const genId = () => Date.now().toString(36) + Math.random().toString(36).substring(2, 11)
const qr = () => `RAVE-${Date.now()}-${Math.random().toString(36).substring(2, 10).toUpperCase()}`
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
const between = (lo, hi) => lo + Math.random() * (hi - lo)
const todayAt = (h, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d }

// ── Escritor por lotes (máx. 400 operaciones por commit) ──
const ops = []
const W = {
  set: (col, id, data) => ops.push({ ref: db.collection(col).doc(id), data }),
  async flush() {
    for (let i = 0; i < ops.length; i += 400) {
      const b = db.batch()
      ops.slice(i, i + 400).forEach((o) => b.set(o.ref, o.data))
      await b.commit()
    }
    ops.length = 0
  },
}

// ── Personas ──
const RAVER = {
  email: 'raver.demo@rave.com', displayName: 'Alejandra González', role: 'user',
  savedArtists: ['Charlotte de Witte', 'Amelie Lens', 'Nina Kraviz'],
  comfortProfile: { quieterAreas: true, stepFree: true, accessibleToilets: true, restAreas: true, minimalText: false },
}
const RAVER2 = {
  email: 'raver2.demo@rave.com', displayName: 'Daniel Castillo', role: 'user',
  savedArtists: ['Boris Brejcha', 'Nina Kraviz'],
}
const ORGANIZER = {
  email: 'organizador.demo@rave.com', displayName: 'Aurora Nights', role: 'organizer',
  brand: {
    name: 'Aurora Nights',
    bio: 'Techno y house en Fortitude Valley, Brisbane. Producciones de club con foco en sonido, seguridad y accesibilidad.',
    city: 'Brisbane', instagram: '@aurora.nights.bne', website: 'auroranights.com.au', founded: '2022',
    logo: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=200&q=80',
    cover: 'https://images.unsplash.com/photo-1549924231-f129b911e442?w=1200&q=80',
  },
}
// Asistentes adicionales (solo perfil, sin login) para que los eventos tengan más gente.
const EXTRA_NAMES = [
  'Mia Thompson', 'Jack Nguyen', 'Isla Murphy', 'Liam Walker', 'Zoe Patel', 'Ethan Brown', 'Ava Martin',
  'Mateo Rojas', 'Sofía Herrera', 'Hannah Kim', 'Callum Reid', 'Priya Sharma', 'Tom Fitzgerald', 'Olivia Chen',
  'Daniel Castillo', 'Grace Sullivan', 'Noah Bennett', 'Camila Duarte', 'Harry Wilson', 'Mei Tanaka',
  'Lachlan Ross', 'Valentina Cruz', 'Oscar Hughes', 'Ella Johnson', 'Andrés Molina',
]

async function upsertAuthUser({ email, displayName }) {
  try {
    const u = await auth.getUserByEmail(email)
    await auth.updateUser(u.uid, PASSWORD ? { password: PASSWORD, displayName } : { displayName })
    return u.uid
  } catch {
    if (!PASSWORD) throw new Error(`La cuenta ${email} no existe. Ejecuta con DEMO_PASSWORD='...' para crearla.`)
    return (await auth.createUser({ email, password: PASSWORD, displayName })).uid
  }
}

async function deleteWhere(col, field, value) {
  const snap = await db.collection(col).where(field, '==', value).get()
  for (let i = 0; i < snap.docs.length; i += 400) {
    const b = db.batch(); snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit()
  }
  return snap.size
}

async function cleanup() {
  const evs = await db.collection('events').where('thesisDemo', '==', true).get()
  for (const ev of evs.docs) {
    for (const col of ['tickets', 'reviews', 'going']) await deleteWhere(col, 'eventId', ev.id)
    await ev.ref.delete()
  }
  for (const col of ['tickets', 'reviews', 'going', 'notifications', 'subscriptions']) {
    await deleteWhere(col, 'thesisDemo', true)
  }
  await deleteWhere('users', 'synthetic', true)
}

// ── Venue: club de dos salas ──
// Coordenadas 0-100. Tipos válidos: zonas (booth, floor, stage, quiet) y servicios
// (entrance, exit, bar, water, toilet, firstaid, rest, smoking).
const CLUB_VENUE = {
  kind: 'club', layout: 'indoor', setting: 'Club · pista principal, back room y chill-out',
  zones: [
    { id: 'booth', label: 'Main Stage', type: 'booth', x: 34, y: 4, w: 32, h: 9 },
    { id: 'floor', label: 'Pista principal', type: 'floor', x: 22, y: 16, w: 56, h: 32 },
    { id: 'backroom', label: 'Back Room · House', type: 'floor', x: 44, y: 56, w: 49, h: 21 },
    { id: 'chill', label: 'Chill-out', type: 'quiet', x: 5, y: 55, w: 33, h: 21 },
  ],
  services: [
    { id: 'gate', type: 'entrance', label: 'Entrada', x: 50, y: 94, accessible: true, walkMin: 0 },
    { id: 'exitE', type: 'exit', label: 'Salida de emergencia (Este)', x: 86, y: 94, accessible: true, walkMin: 2 },
    { id: 'exitW', type: 'exit', label: 'Salida de emergencia (Oeste)', x: 14, y: 94, walkMin: 2 },
    { id: 'barE', type: 'bar', label: 'Bar (Este)', x: 88, y: 24, walkMin: 2 },
    { id: 'barW', type: 'bar', label: 'Bar (Oeste)', x: 12, y: 24, walkMin: 2 },
    { id: 'waterE', type: 'water', label: 'Agua (Este)', x: 88, y: 37, walkMin: 2 },
    { id: 'waterW', type: 'water', label: 'Agua (Oeste)', x: 12, y: 37, walkMin: 2 },
    { id: 'aid', type: 'firstaid', label: 'First Aid', x: 83, y: 51, walkMin: 3 },
    { id: 'toiletE', type: 'toilet', label: 'Baños (Este)', x: 90, y: 82, accessible: true, walkMin: 3 },
    { id: 'toiletS', type: 'toilet', label: 'Baños (Sur)', x: 68, y: 86, walkMin: 3 },
    { id: 'rest', type: 'rest', label: 'Zona de respiro', x: 30, y: 85, accessible: true, walkMin: 3 },
    { id: 'smoking', type: 'smoking', label: 'Zona de fumadores', x: 11, y: 80, walkMin: 3 },
  ],
  knowBeforeYouGo: [
    'Trae documento de identidad (evento +18)',
    'Agua potable gratis en el bar y en los puntos de agua',
    'Guardarropa en la entrada',
    'Salidas de emergencia señalizadas a ambos lados de la sala',
    'Chill-out con nivel de sonido reducido y asientos',
    'Primeros auxilios junto a la pista principal',
  ],
}

const REVIEWS_V1 = [
  { rating: 5, text: 'Sonido impecable toda la noche y la entrada con QR fue rapidísima. Repito seguro.' },
  { rating: 5, text: 'La mejor producción que he visto en Brisbane este año. El cierre fue épico.' },
  { rating: 4, text: 'Muy buen ambiente y el venue es espectacular. Solo hubo fila en la barra.' },
  { rating: 5, text: 'Me gustó mucho la zona chill-out y que el agua fuera gratis.' },
  { rating: 4, text: 'Buena organización: entré en menos de dos minutos con el código QR.' },
  { rating: 3, text: 'Música genial, pero la pista principal estuvo muy llena después de la medianoche.' },
  { rating: 5, text: 'Visuales y luces a otro nivel. Se nota el cuidado por los detalles.' },
  { rating: 4, text: 'Buen flujo de gente y personal amable. Faltó señalización hacia los baños.' },
  { rating: 5, text: 'Primera vez con este colectivo y no será la última. Impecable.' },
  { rating: 4, text: 'Precio justo para la calidad del line-up. Muy recomendable.' },
  { rating: 5, text: 'El mapa del venue me ayudó a ubicar la zona de descanso desde el primer momento.' },
  { rating: 4, text: 'Gran noche. Las puertas abrieron a tiempo y todo fue fluido.' },
]
const REVIEWS_V2 = [
  { rating: 5, text: 'Volví por segunda vez y subieron el nivel: mejor sonido en el back room.' },
  { rating: 4, text: 'El set de cierre valió cada minuto. La salida a las 3 am fue ordenada.' },
  { rating: 5, text: 'Seguridad atenta sin ser invasiva. Me sentí cómoda toda la noche.' },
  { rating: 4, text: 'Gran selección de house en la segunda sala. La barra se llenó a medianoche.' },
  { rating: 5, text: 'Lo mejor es que se nota que piensan en la accesibilidad: rutas claras y baños accesibles.' },
  { rating: 3, text: 'Buena música, pero hizo calor en la pista. Faltó ventilación.' },
  { rating: 5, text: 'Compré en preventa y el precio fue excelente. Volveré a la próxima.' },
  { rating: 4, text: 'Producción cuidada y puntualidad en los horarios del line-up.' },
  { rating: 5, text: 'Ambiente respetuoso y buena vibra. Se nota la comunidad que están armando.' },
  { rating: 4, text: 'Muy buena experiencia. El QR en la puerta evitó la fila de siempre.' },
]
const RAVER_REVIEWS = {
  vol1: { rating: 5, text: 'Mi primera noche con Aurora Nights y quedé enganchada. El mapa del venue y la zona de respiro me vinieron perfecto.' },
  vol2: { rating: 4, text: 'Gran line-up y entrada ágil con el QR. Solo mejoraría la ventilación de la pista.' },
  past1: { rating: 5, text: 'Techno de pista duro y buen sonido. De lo mejor del año.' },
  past2: { rating: 4, text: 'Ambiente increíble y producción sólida. Volvería sin dudarlo.' },
  past3: { rating: 5, text: 'Atardecer, buena música y organización impecable.' },
}

async function run() {
  await cleanup()

  const now = Date.now()
  const raverUid = await upsertAuthUser(RAVER)
  const orgUid = await upsertAuthUser(ORGANIZER)
  const raver2Uid = await upsertAuthUser(RAVER2)

  // Eventos pasados de otros organizadores donde el raver "ya estuvo".
  const seedPast = []
  for (const title of ['CONCRETE — Warehouse Session', 'Basement 003', 'Riverbank Sunset Open Air']) {
    const s = await db.collection('events').where('title', '==', title).limit(1).get()
    if (!s.empty) seedPast.push(s.docs[0].data())
  }

  // Asistentes: ravers existentes + adicionales (solo perfil).
  const existing = (await db.collection('users').where('role', '==', 'user').get()).docs
    .map((d) => d.data()).filter((u) => u.id !== raverUid && u.id !== raver2Uid && !u.thesisDemo)
  const extras = EXTRA_NAMES.map((name, i) => {
    const id = `demo-att-${String(i + 1).padStart(2, '0')}`
    const u = {
      id, email: `${name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.')}@example.com`,
      displayName: name, role: 'user', favorites: [], stats: { eventsAttended: Math.floor(between(1, 9)), totalSpent: 0 },
      createdAt: new Date(now - between(40, 400) * DAY).toISOString(), thesisDemo: true, synthetic: true,
    }
    W.set('users', id, u)
    return u
  })
  const pool = shuffle([...existing, ...extras])

  // ── Perfiles ──
  let spent = 0
  const attended = []
  const raverTickets = []
  const mkTicket = (event, user, tierName, price, purchaseMs, used, usedMs) => {
    const id = genId()
    const t = {
      id, eventId: event.id, userId: user.id, tierName: tierName || null, pricePaid: price,
      purchaseDate: new Date(purchaseMs).toISOString(), status: used ? 'used' : 'valid',
      qrCode: qr(), thesisDemo: true,
    }
    if (used) t.usedAt = new Date(usedMs).toISOString()
    W.set('tickets', id, t)
    return t
  }
  const mkGoing = (event, user) => { const id = genId(); W.set('going', id, { id, userId: user.id, eventId: event.id, thesisDemo: true }) }
  const mkReview = (event, user, rv, atMs) => {
    const id = genId()
    W.set('reviews', id, { id, userId: user.id, eventId: event.id, userName: user.displayName || null, rating: rv.rating, text: rv.text, createdAt: new Date(atMs).toISOString(), thesisDemo: true })
  }
  const mkNotif = (userId, n, atMs, read) => {
    const id = genId()
    W.set('notifications', id, { id, userId, read, createdAt: new Date(atMs).toISOString(), thesisDemo: true, ...n })
  }

  // Organizador (perfil con marca)
  W.set('users', orgUid, {
    id: orgUid, email: ORGANIZER.email, displayName: ORGANIZER.displayName, role: 'organizer',
    favorites: [], stats: { eventsAttended: 0, totalSpent: 0 }, brand: ORGANIZER.brand,
    createdAt: new Date(now - 140 * DAY).toISOString(), thesisDemo: true,
  })
  const org = { id: orgUid }
  const baseEvent = {
    location: 'The TBC Club', address: '365 Brunswick St, Fortitude Valley', city: 'Brisbane',
    genre: 'Techno', imagePos: 50, minAge: 18, venue: CLUB_VENUE, venueAuthored: true, venueVersion: 5,
    organizerId: org.id, status: 'active', thesisDemo: true,
  }

  // ── Eventos pasados de Aurora Nights ──
  const mkPast = (title, description, daysAgo, price, capacity, lineup, img, buyersN, reviews, key, place = {}) => {
    const st = new Date(now - daysAgo * DAY); st.setHours(22, 0, 0, 0)
    const ev = {
      ...baseEvent, id: genId(), title, description, date: ymd(st), time: '22:00', duration: 7,
      price, pricingMode: 'single', tiers: [], capacity, lineup, imageUrl: img, ...place,
      ticketsSold: 0, tierSold: {}, createdAt: new Date(st.getTime() - 40 * DAY).toISOString(),
    }
    const buyers = shuffle(pool).slice(0, buyersN)
    buyers.forEach((u, k) => mkTicket(ev, u, null, price, st.getTime() - between(2, 28) * DAY, k % 9 !== 0, st.getTime() + between(5, 150) * MIN))
    const rt = mkTicket(ev, { id: raverUid }, null, price, st.getTime() - 8 * DAY, true, st.getTime() + 28 * MIN)
    ev.ticketsSold = buyers.length + 1
    W.set('events', ev.id, ev)
    shuffle(buyers.filter((_, k) => k % 9 !== 0)).slice(0, reviews.length).forEach((u, k) => mkReview(ev, u, reviews[k], st.getTime() + (11 + k * 4) * HOUR))
    mkReview(ev, { id: raverUid, displayName: RAVER.displayName }, RAVER_REVIEWS[key], st.getTime() + 26 * HOUR)
    attended.push({ ev, price, st })
    mkNotif(raverUid, { type: 'purchase', title: `Ticket comprado: ${title}`, message: `Tu entrada para ${title} está lista. Revisa tu QR en Mis Tickets.`, eventId: ev.id, image: img }, rt.purchaseDate ? Date.parse(rt.purchaseDate) : st.getTime() - 8 * DAY, true)
    return ev
  }
  const IMG_A = 'https://images.unsplash.com/photo-1549924231-f129b911e442?w=1200&q=80'
  const IMG_B = 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=1200&q=80'
  const vol1 = mkPast('Warehouse Sessions 001', 'La primera Warehouse Session de Aurora Nights: techno de pista en The Triffid, sonido potente y un recinto pensado para bailar con comodidad.', 40, 22, 90,
    [{ name: 'Nina Kraviz', time: '01:00' }, { name: 'Boris Brejcha', time: '22:00' }], IMG_A, 58, REVIEWS_V1, 'vol1', { location: 'The Triffid', address: '7-9 Stratton St, Newstead' })
  const vol2 = mkPast('Warehouse Sessions 002', 'Segunda edición en Fortitude Music Hall, con dos salas: pista principal de techno y back room de house hasta el cierre.', 12, 28, 100,
    [{ name: 'Amelie Lens', time: '00:30' }, { name: 'Charlotte de Witte', time: '02:00' }], IMG_B, 66, REVIEWS_V2, 'vol2', { location: 'Fortitude Music Hall', address: '312 Brunswick St, Fortitude Valley' })
  void vol1; void vol2

  // ── Historial del raver en eventos de otros organizadores ──
  const keys = ['past1', 'past2', 'past3']
  seedPast.forEach((ev, k) => {
    const st = new Date(`${ev.date}T22:00:00`)
    const price = ev.price || 30
    const t = mkTicket(ev, { id: raverUid }, null, price, st.getTime() - 10 * DAY, true, st.getTime() + 40 * MIN)
    mkReview(ev, { id: raverUid, displayName: RAVER.displayName }, RAVER_REVIEWS[keys[k]], st.getTime() + 20 * HOUR)
    mkNotif(raverUid, { type: 'purchase', title: `Ticket comprado: ${ev.title}`, message: `Tu entrada para ${ev.title} está lista. Revisa tu QR en Mis Tickets.`, eventId: ev.id, image: ev.imageUrl }, Date.parse(t.purchaseDate), true)
    attended.push({ ev, price, st })
  })
  attended.forEach((a) => { spent += a.price })

  // ── Valley Techno Night: hoy 21:00. Early Bird y First Release agotadas. ──
  // Hora de inicio opcional: `node scripts/create-thesis-demo.mjs 21:00` (por defecto 21:00).
  // También acepta minutos desde ahora: `+120` = empieza en 2 h (redondeado a 5 min).
  const arg = process.argv[2] || '21:00'
  let start
  if (arg.startsWith('+')) {
    start = new Date(Date.now() + (parseInt(arg.slice(1), 10) || 0) * MIN)
    start.setMinutes(Math.round(start.getMinutes() / 5) * 5, 0, 0)
  } else {
    const [sh, sm] = arg.split(':').map((n) => parseInt(n, 10) || 0)
    start = todayAt(sh, sm)
  }
  const at = (offMin) => hm(new Date(start.getTime() + offMin * MIN))
  const tiers = [
    { name: 'Early Bird', price: 20, qty: 15 },
    { name: 'First Release', price: 30, qty: 30 },
    { name: 'Final Release', price: 40, qty: 15 },
  ]
  const soldPlan = { 'Early Bird': 15, 'First Release': 30, 'Final Release': 8 }
  const mainId = genId()
  const main = {
    ...baseEvent, id: mainId, title: 'Valley Techno Night',
    description: 'Una noche de techno con cuatro de los nombres más fuertes del género, en el corazón de Fortitude Valley. Tres espacios (pista principal, back room y chill-out), agua gratis y guardarropa en la entrada. Entrada digital con código QR, solo mayores de 18.',
    date: ymd(start), time: hm(start), duration: 6, price: 40, pricingMode: 'tiers', tiers, capacity: 60,
    imageUrl: 'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=1200&q=80',
    lineup: [
      { name: 'Charlotte de Witte', time: at(270) },
      { name: 'Amelie Lens', time: at(180) },
      { name: 'Nina Kraviz', time: at(90) },
      { name: 'Boris Brejcha', time: at(0) },
    ],
    ticketsSold: 53, tierSold: soldPlan, createdAt: new Date(now - 45 * DAY).toISOString(),
  }
  W.set('events', mainId, main)
  const buyers = shuffle(pool).slice(0, 53)
  let i = 0
  let raver2Ticket = null
  for (const [tierName, n] of Object.entries(soldPlan)) {
    const price = tiers.find((t) => t.name === tierName).price
    const [lo, hi] = tierName === 'Early Bird' ? [26, 40] : tierName === 'First Release' ? [6, 25] : [0.2, 5]
    for (let k = 0; k < n; k++, i++) {
      // El segundo raver (respaldo de la demo) ya tiene su ticket de Final Release.
      const owner = tierName === 'Final Release' && k === 0 ? { id: raver2Uid } : buyers[i]
      // Si la puerta ya abrió, unos pocos asistentes ya entraron (nunca el respaldo).
      const doorsOpenMin = (now - (start.getTime() - 2 * HOUR)) / MIN
      const used = doorsOpenMin > 0 && owner.id !== raver2Uid && i < 7
      const usedAt = now - Math.min(doorsOpenMin, 15) * Math.random() * MIN
      const t = mkTicket(main, owner, tierName, price, now - between(lo, hi) * DAY, used, usedAt)
      if (owner.id === raver2Uid) raver2Ticket = t
    }
  }
  buyers.slice(0, 44).forEach((u) => mkGoing(main, u))
  mkGoing(main, { id: raver2Uid })

  // ── Próximos eventos de otras marcas (calendario con movimiento) ──
  const OTHER = [
    { email: 'nocturn@rave.com', days: 2, time: '22:00', title: 'NOCTURN · Friday Club', genre: 'Techno', location: 'The MET Brisbane', address: '256 Wickham St, Fortitude Valley',
      price: 35, capacity: 80, sold: 61, lineup: ['Ben Klock', 'ANNA'], img: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=1200&q=80',
      description: 'Viernes de techno en The MET con dos referentes del sonido de Berlín. Entrada digital con QR, +18.' },
    { email: 'subsuelo@rave.com', days: 3, time: '23:00', title: 'Basement 004', genre: 'Techno', location: 'The Foundry', address: '228 Wickham St, Fortitude Valley',
      price: 30, capacity: 50, sold: 44, lineup: ['Reinier Zonneveld', 'Adam Beyer'], img: 'https://images.unsplash.com/photo-1574391884720-bbc3740c59d1?w=1200&q=80',
      description: 'La cuarta edición de Basement: techno crudo en un espacio industrial, hasta el cierre.' },
    { email: 'aurora@rave.com', days: 9, time: '16:00', title: 'Riverbank Sunset Sessions', genre: 'Melodic Techno', location: 'Riverstage', address: 'Botanic Gardens, Brisbane City',
      price: 45, capacity: 150, sold: 72, lineup: ['Tale Of Us', 'Anyma'], img: 'https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?w=1200&q=80',
      description: 'Melodic techno al aire libre junto al río, del atardecer a la noche.', layout: 'outdoor' },
  ]
  for (const o of OTHER) {
    const os = await db.collection('users').where('email', '==', o.email).limit(1).get()
    if (os.empty) continue
    const st = new Date(now + o.days * DAY); const [oh, om] = o.time.split(':').map(Number); st.setHours(oh, om, 0, 0)
    const ev = {
      ...baseEvent, id: genId(), organizerId: os.docs[0].id, title: o.title, description: o.description,
      date: ymd(st), time: o.time, duration: 6, price: o.price, pricingMode: 'single', tiers: [],
      capacity: o.capacity, genre: o.genre, location: o.location, address: o.address, imageUrl: o.img,
      lineup: o.lineup.map((name, k) => ({ name, time: hm(new Date(st.getTime() + (o.lineup.length - 1 - k) * 2 * HOUR)) })),
      venue: { ...CLUB_VENUE, layout: o.layout || 'indoor', setting: o.layout === 'outdoor' ? 'Al aire libre · escenario principal y zona chill' : CLUB_VENUE.setting },
      ticketsSold: o.sold, tierSold: {}, createdAt: new Date(now - 30 * DAY).toISOString(),
    }
    const ob = shuffle(pool).slice(0, o.sold)
    ob.forEach((u) => mkTicket(ev, u, null, o.price, now - between(0.1, 28) * DAY, false))
    ob.slice(0, Math.round(o.sold * 0.7)).forEach((u) => mkGoing(ev, u))
    ev.ticketsSold = ob.length
    W.set('events', ev.id, ev)
  }

  // ── Perfil completo del raver ──
  W.set('users', raverUid, {
    id: raverUid, email: RAVER.email, displayName: RAVER.displayName, role: 'user',
    favorites: [], savedArtists: RAVER.savedArtists, comfortProfile: RAVER.comfortProfile,
    stats: { eventsAttended: attended.length, totalSpent: spent },
    createdAt: new Date(now - 210 * DAY).toISOString(), thesisDemo: true,
  })

  W.set('users', raver2Uid, {
    id: raver2Uid, email: RAVER2.email, displayName: RAVER2.displayName, role: 'user',
    favorites: [], savedArtists: RAVER2.savedArtists, stats: { eventsAttended: 3, totalSpent: 66 },
    createdAt: new Date(now - 160 * DAY).toISOString(), thesisDemo: true,
  })

  // Suscripciones y notificaciones
  const subTargets = [main]
  for (const title of ['NOCTURN Midnight', 'Melodic Journey']) {
    const s = await db.collection('events').where('title', '==', title).limit(1).get()
    if (!s.empty) subTargets.push(s.docs[0].data())
  }
  subTargets.forEach((ev, k) => {
    const id = genId()
    W.set('subscriptions', id, { id, userId: raverUid, eventId: ev.id, createdAt: new Date(now - (20 - k * 4) * DAY).toISOString(), reminded: k === 0, thesisDemo: true })
  })
  mkNotif(raverUid, { type: 'reminder', title: 'Se acerca: Valley Techno Night', message: 'Valley Techno Night es hoy. ¡No te lo pierdas!', eventId: mainId, image: main.imageUrl }, now - 40 * MIN, false)

  await W.flush()

  console.log('\nListo.\n')
  console.log(`Raver:       ${RAVER.email}   (${RAVER.displayName})`)
  console.log(`Organizador: ${ORGANIZER.email}`)
  console.log(`\nPuertas (escáner habilitado) desde las ${hm(new Date(start.getTime() - 2 * HOUR))} hasta las ${hm(new Date(start.getTime() + 6 * HOUR))}`)
  console.log(`Principal: "${main.title}"  ${main.date} ${main.time}  ·  53/60 vendidos (88 %) · Early Bird y First Release agotadas, Final Release 8/15 · el raver NO tiene ticket`)
  console.log(`Respaldo:  ${RAVER2.email}   (${RAVER2.displayName})  ·  ticket válido de Final Release para "${main.title}": ${raver2Ticket.qrCode}`)
  console.log(`Historial raver: ${attended.length} eventos asistidos · gasto total AUD ${spent} · ${RAVER.savedArtists.length} artistas guardados`)
  process.exit(0)
}
run().catch((e) => { console.error(e); process.exit(1) })

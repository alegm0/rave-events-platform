// Corrige datos de demo incoherentes (sobre todo los de seed.mjs):
//  - Tickets escaneados fuera de la ventana de ingreso: usedAt pasa a una hora
//    entre el inicio del evento y 150 min después.
//  - Tickets comprados después de que empezó el evento: purchaseDate pasa a
//    2-28 días antes del inicio.
//  - Reviews de personas que no asistieron (sin ticket escaneado): se borran.
//  - Reviews escritas antes de que terminara el evento: se mueven a después.
// Antes de escribir guarda un respaldo JSON de todo lo que cambia en backups/.
//
//   node scripts/fix-coherence.mjs          (solo muestra lo que haría)
//   node scripts/fix-coherence.mjs --apply  (respalda y aplica)
//
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
const KEY = new URL('../rave-platform-firebase-adminsdk-fbsvc-e51b46af1f.json', import.meta.url)
initializeApp({ credential: cert(JSON.parse(readFileSync(KEY))) })
const db = getFirestore()
const APPLY = process.argv.includes('--apply')
const MIN = 60000, HOUR = 3600000, DAY = 86400000
const startOf = (e) => { const [h, m] = (e.time || '23:00').split(':').map(Number); const s = new Date(`${e.date}T00:00:00`); s.setHours(h, m, 0, 0); return s.getTime() }
const endOf = (e) => startOf(e) + (e.duration || 6) * HOUR
const between = (lo, hi) => lo + Math.random() * (hi - lo)

const [tix, evs, revs] = await Promise.all(['tickets', 'events', 'reviews'].map((c) => db.collection(c).get().then((s) => s.docs.map((d) => d.data()))))
const ev = new Map(evs.map((e) => [e.id, e]))
const ticketUpdates = [], reviewDeletes = [], reviewUpdates = []

for (const t of tix) {
  const e = ev.get(t.eventId); if (!e?.date) continue
  const st = startOf(e), end = endOf(e), patch = {}
  if (t.purchaseDate && Date.parse(t.purchaseDate) > st) patch.purchaseDate = new Date(st - between(2, 28) * DAY).toISOString()
  if (t.usedAt) {
    const u = Date.parse(t.usedAt)
    if (u < st - 2 * HOUR || u > end) patch.usedAt = new Date(st + between(5, Math.min(150, (end - st) / MIN - 10)) * MIN).toISOString()
  }
  if (Object.keys(patch).length) ticketUpdates.push({ before: t, patch })
}
const attended = new Set(tix.filter((t) => t.status === 'used').map((t) => `${t.userId}|${t.eventId}`))
for (const r of revs) {
  const e = ev.get(r.eventId); if (!e) continue
  if (!attended.has(`${r.userId}|${r.eventId}`)) { reviewDeletes.push(r); continue }
  if (Date.parse(r.createdAt) < endOf(e)) reviewUpdates.push({ before: r, patch: { createdAt: new Date(endOf(e) + between(2, 30) * HOUR).toISOString() } })
}
const byTitle = (list, get) => list.reduce((acc, x) => { const k = ev.get(get(x))?.title; acc[k] = (acc[k] || 0) + 1; return acc }, {})
console.log('Tickets a corregir:', ticketUpdates.length, byTitle(ticketUpdates, (x) => x.before.eventId))
console.log('Reviews de no asistentes a borrar:', reviewDeletes.length, reviewDeletes.map((r) => `${r.userName} · ${ev.get(r.eventId)?.title}`))
console.log('Reviews anteriores al fin del evento:', reviewUpdates.length)
if (!APPLY) { console.log('\nSolo vista previa. Ejecuta con --apply para aplicar.'); process.exit(0) }

mkdirSync(new URL('../backups/', import.meta.url), { recursive: true })
const file = new URL(`../backups/coherence-${Date.now()}.json`, import.meta.url)
writeFileSync(file, JSON.stringify({ tickets: ticketUpdates.map((x) => x.before), reviewsDeleted: reviewDeletes, reviewsUpdated: reviewUpdates.map((x) => x.before) }, null, 2))
console.log('Respaldo:', file.pathname)
let batch = db.batch(), n = 0
const push = async (fn) => { fn(batch); if (++n % 400 === 0) { await batch.commit(); batch = db.batch() } }
for (const x of ticketUpdates) await push((b) => b.update(db.collection('tickets').doc(x.before.id), x.patch))
for (const r of reviewDeletes) await push((b) => b.delete(db.collection('reviews').doc(r.id)))
for (const x of reviewUpdates) await push((b) => b.update(db.collection('reviews').doc(x.before.id), x.patch))
await batch.commit()
console.log('Listo.')
process.exit(0)

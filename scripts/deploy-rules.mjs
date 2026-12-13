// Publica firestore.rules con el Admin SDK (sin firebase-tools ni login).
// Guarda antes la versión activa en backups/ por si hay que volver atrás.
//
//   node scripts/deploy-rules.mjs
//
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getSecurityRules } from 'firebase-admin/security-rules'
initializeApp({ credential: cert(JSON.parse(readFileSync(new URL('../rave-platform-firebase-adminsdk-fbsvc-e51b46af1f.json', import.meta.url)))) })
const rules = getSecurityRules()
const current = await rules.getFirestoreRuleset()
mkdirSync(new URL('../backups/', import.meta.url), { recursive: true })
writeFileSync(new URL(`../backups/firestore-rules-${current.name.split('/').pop()}.rules`, import.meta.url), current.source[0].content)
console.log('Respaldo de las reglas activas:', current.name)
const source = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
const rs = await rules.releaseFirestoreRulesetFromSource(source)
console.log('Reglas publicadas:', rs.name, rs.createTime)
process.exit(0)

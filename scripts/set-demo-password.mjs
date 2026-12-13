// Cambia SOLO la contraseña de las cuentas de la demo (no toca ningún dato).
// La contraseña nunca va en el código: se pasa por la variable DEMO_PASSWORD.
//
//   DEMO_PASSWORD='tu-clave' node scripts/set-demo-password.mjs
//
import { readFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const KEY = new URL('../rave-platform-firebase-adminsdk-fbsvc-e51b46af1f.json', import.meta.url)
initializeApp({ credential: cert(JSON.parse(readFileSync(KEY))) })

const PASSWORD = process.env.DEMO_PASSWORD
if (!PASSWORD || PASSWORD.length < 6) {
  console.error("Indica la contraseña (mínimo 6 caracteres): DEMO_PASSWORD='...' node scripts/set-demo-password.mjs")
  process.exit(1)
}
const EMAILS = ['raver.demo@rave.com', 'raver2.demo@rave.com', 'organizador.demo@rave.com']
for (const email of EMAILS) {
  const u = await getAuth().getUserByEmail(email)
  await getAuth().updateUser(u.uid, { password: PASSWORD })
  console.log('✓', email)
}
console.log('Listo. Las tres cuentas usan la contraseña que indicaste.')
process.exit(0)

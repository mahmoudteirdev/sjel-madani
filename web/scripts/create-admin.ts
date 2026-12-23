// npm run create-admin     makes an admin account on the server, asking for the name, username and password here.
// The first account can only be made this way: a set-up page on the internet would belong to whoever opens it first.
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { createAuth, createUser } from '../server/accounts.ts'
import { accountsDb } from '../server/db.ts'

const { DATABASE_URL, AUTH_SECRET } = process.env
if (!DATABASE_URL || !AUTH_SECRET) throw new Error('run «npm run setup-db» first')

// Typed passwords are not shown.
let hidden = false
const output = new Writable({ write: (chunk, _enc, done) => { if (!hidden) process.stdout.write(chunk); done() } })
const rl = createInterface({ input: process.stdin, output, terminal: true })
const ask = async (label: string, secret = false) => {
  const answer = rl.question(label)
  hidden = secret // from here on, so the question itself is shown
  await answer
  if (secret) process.stdout.write('\n')
  hidden = false
  return answer
}

const { db, close } = accountsDb(DATABASE_URL)
try {
  const name = await ask('الاسم الكامل: ')
  const username = await ask('اسم المستخدم (حروف لاتينية): ')
  const password = await ask('كلمة المرور (8 أحرف على الأقل، لا تظهر أثناء الكتابة): ', true)
  if (password !== await ask('تأكيد كلمة المرور: ', true)) throw new Error('كلمتا المرور غير متطابقتين.')
  const auth = createAuth(db, { secret: AUTH_SECRET, url: 'http://localhost' })
  const u = await createUser(db, auth, { name, username, password, role: 'admin', mustChange: false })
  console.log(`تم إنشاء حساب المدير «${u.username}».`)
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
} finally {
  rl.close()
  await close()
}

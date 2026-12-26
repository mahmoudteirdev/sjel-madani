// npm run create-admin     makes an admin account on the server, asking for the name, username and password here.
// On Windows, create-admin.cmd in the project's folder starts it with a double click.
// The first account can only be made this way: a set-up page on the internet would belong to whoever opens it first.
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { createAuth, createUser, MAX_PASSWORD, USERNAME, UserError } from '../server/accounts.ts'
import { accountsDb } from '../server/db.ts'
import { MIN_PASSWORD, normalizeUsername } from '../src/auth/accounts.ts'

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

/** Asks again until the answer is usable. wrong: what to say about an answer that is not. */
const askFor = async (label: string, wrong: (answer: string) => string | false, secret = false) => {
  for (;;) {
    const answer = await ask(label, secret)
    const problem = wrong(answer)
    if (!problem) return answer
    console.log(`  ${problem}`)
  }
}

const { db, close } = accountsDb(DATABASE_URL)
try {
  console.log('Create an admin account for the Sjel Madani website and app.\n')
  const name = await askFor('Full name: ', a => !a.trim() && 'Please type a name.')
  const username = await askFor('Username: ', a => !USERNAME.test(normalizeUsername(a)) && 'Use 3 to 32 English letters, digits, or . _ - with no spaces.')
  let password: string
  for (;;) {
    password = await askFor('Password (8 to 128 characters, not shown while you type): ', a => (a.length < MIN_PASSWORD || a.length > MAX_PASSWORD) && 'Use 8 to 128 characters.', true)
    if (password === await ask('Repeat the password: ', true)) break
    console.log('  The two passwords do not match. Type both again.')
  }
  const auth = createAuth(db, { secret: AUTH_SECRET, url: 'http://localhost' })
  const u = await createUser(db, auth, { name, username, password, role: 'admin', mustChange: false })
  console.log(`\nAdmin account "${u.username}" is ready. You can sign in now.`)
} catch (e) {
  // The answers are checked above, so what is left for createUser to refuse is a name in use. Any other error is not
  // shown whole: the database's own text repeats what was sent to it.
  console.error(e instanceof UserError ? '\nThis username is already taken. Run the script again with another one.' : '\nThe account was not created. Check your internet connection and run the script again.')
  process.exitCode = 1
} finally {
  rl.close()
  await close()
}

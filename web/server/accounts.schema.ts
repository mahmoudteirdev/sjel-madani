// Accounts in Postgres: schema «app», apart from «registry», which is replaced whenever the registry is loaded.
// user, session, account and verification are the tables Better Auth expects; user's columns after «username» are ours.
import { bigint, boolean, index, integer, jsonb, pgSchema, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'
import { ROLES } from '../src/auth/accounts.ts'
import type { Action, FileInfo } from '../src/auth/entry.ts'

export const app = pgSchema('app')
const time = () => timestamp({ withTimezone: true })

export const user = app.table('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  /** Better Auth requires one; nobody signs in with it and nothing is sent to it (see users.ts). */
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: time().notNull().defaultNow(),
  updatedAt: time().notNull().defaultNow(),
  username: text().notNull().unique(),
  role: text({ enum: ROLES as ['clerk', 'hr', 'admin'] }).notNull(),
  mustChange: boolean().notNull(),
  lockedReason: text({ enum: ['admin', 'unusual'] }),
  lockedAt: time(),
  lastLogin: time(),
  note: text().notNull().default(''),
})

export const session = app.table('session', {
  id: text().primaryKey(),
  userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
  token: text().notNull().unique(),
  expiresAt: time().notNull(),
  ipAddress: text(),
  userAgent: text(),
  createdAt: time().notNull().defaultNow(),
  updatedAt: time().notNull().defaultNow(),
}, t => [index().on(t.userId)])

/** The password hash (scrypt) lives here. */
export const account = app.table('account', {
  id: text().primaryKey(),
  userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
  accountId: text().notNull(),
  providerId: text().notNull(),
  password: text(),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: time(),
  refreshTokenExpiresAt: time(),
  scope: text(),
  createdAt: time().notNull().defaultNow(),
  updatedAt: time().notNull().defaultNow(),
}, t => [index().on(t.userId)])

/** Required by Better Auth for e-mail codes, which we do not send: stays empty. */
export const verification = app.table('verification', {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: time().notNull(),
  createdAt: time().notNull().defaultNow(),
  updatedAt: time().notNull().defaultNow(),
})

/**
 * Failed logins in a row by username, whether or not the account exists, so the answer never tells which do. Also
 * by address, as «IP:…», where lockedUntil is the end of the counting period.
 */
export const loginAttempt = app.table('login_attempt', {
  username: text().primaryKey(),
  failed: integer().notNull(),
  lockedUntil: time(),
  at: time().notNull().defaultNow(),
})

/**
 * «سجل الاطلاع»: who searched for, opened, copied or took out what. The server's role may add and read, nothing else
 * (setup-db.ts); app.prune_log() drops what is over 365 days old. No link to «user», so it outlives any account.
 */
export const log = app.table('log', {
  seq: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  t: time().notNull().defaultNow(),
  userId: text().notNull(),
  /** The name at the time, so the log still reads right after a rename. */
  userName: text().notNull(),
  action: text().$type<Action>().notNull(),
  text: text().notNull(),
  idMask: text(),
  /** Keyed (LOG_KEY): a plain hash of nine digits is undone by trying them all. */
  idHash: text(),
  file: jsonb().$type<FileInfo>(),
  /** One person's record was shown: opened, or the only result of a search. These are the ones counted for «نشاط غير معتاد». */
  seen: boolean().notNull().default(false),
  /** For «نشاط غير معتاد»: too many people opened, or too many records sent. */
  alert: text({ enum: ['views', 'rows'] }),
}, t => [index().on(t.t), index().on(t.userId, t.t)])

/** Records sent to each user, by hour. */
export const usage = app.table('usage', {
  userId: text().notNull().references(() => user.id, { onDelete: 'cascade' }),
  hour: time().notNull(),
  rows: integer().notNull(),
}, t => [primaryKey({ columns: [t.userId, t.hour] })])

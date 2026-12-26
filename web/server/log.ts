// The access log and the limits that go with it, written by the server before anything is sent: an answer that cannot
// be logged is not given. The rules for what is unusual are those of src/auth/entry.ts; the limit on records is new,
// since a request written by hand never «opens» a card.
import { createHmac } from 'node:crypto'
import { and, count, desc, eq, gt, gte, isNotNull, lt, sql, type SQL } from 'drizzle-orm'
import { can, type PublicUser, type Role } from '../src/auth/accounts.ts'
import { KEEP_DAYS, maskId, UNUSUAL_VIEWS, type Action, type FileInfo, type LogFilter, type LogPage } from '../src/auth/entry.ts'
import { normalize } from '../src/search/search.ts'
import { count as number } from '../src/ui/format.ts'
import type { Db } from './accounts.ts'
import { log, session, usage, user } from './accounts.schema.ts'

/**
 * The most records sent to one user in an hour and in 24 hours: well above a full day of work at the counter, and
 * far below the registry. HR also need room for lists of 5,000 IDs, the admin for files of 50,000.
 */
export const ROWS: Record<Role, { hour: number; day: number }> = {
  clerk: { hour: 5_000, day: 20_000 },
  hr: { hour: 15_000, day: 40_000 },
  admin: { hour: 100_000, day: 200_000 },
}
/** The same search or the same person again within this time is one entry (the next page, the card and then its household). */
const SAME_MINUTES = 10

/** The user was just locked for opening too many records. */
export class LockedOut extends Error {}
/** The user has been sent as many records as the hour or the day allows. */
export class TooMany extends Error {}

export interface Event {
  action: Exclude<Action, 'alert'>
  text: string
  /** The full ID, if it is about one person. */
  id?: string | null
  file?: FileInfo
  /** That person's record is about to be shown. */
  seen?: boolean
}

const minutesAgo = (n: number) => sql`now() - ${n} * interval '1 minute'`
/** A whole national ID typed inside a text is masked there too. */
const withoutIds = (s: string) => s.replace(/[\d٠-٩](?:\s?[\d٠-٩]){8,}/g, d => maskId(normalize(d.replace(/\s/g, ''), true)))

export function createLog(db: Db, key: string) {
  const hash = (id: string) => createHmac('sha256', key).update(id).digest('hex')

  /** Adds the entry, unless `unless` finds one like it already there. */
  const add = (to: Db, me: PublicUser, e: Omit<Event, 'action'> & { action: Action }, alert: 'views' | 'rows' | null, unless?: SQL) => {
    const { id = null, file = null, seen = false } = e
    return to.execute(sql`insert into app.log (user_id, user_name, action, text, id_mask, id_hash, file, seen, alert)
      select ${me.id}, ${me.name}, ${e.action}, ${withoutIds(e.text)}, ${id && maskId(id)}, ${id && hash(id)}, ${file && JSON.stringify(file)}::jsonb, ${seen}::boolean, ${alert}
      ${unless ? sql`where not exists (select from app.log where user_id = ${me.id} and ${unless})` : sql``}`)
  }
  /** One at a time per user, so requests sent together are counted together. */
  const inTurn = <T>(me: PublicUser, f: (tx: Db) => Promise<T>) => db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${me.id}, 0))`)
    return f(tx as unknown as Db)
  })

  return {
    /**
     * Logs one action. If it shows one person it checks the last hour: more than 40 different people locks the account until
     * an admin unlocks it, and alerts. Admins only get the alert, or nobody might be left to manage the accounts.
     */
    async record(me: PublicUser, e: Event) {
      const same = sql`action = ${e.action} and text = ${withoutIds(e.text)} and id_hash is not distinct from ${e.id ? hash(e.id) : null}::text and t > ${minutesAgo(SAME_MINUTES)}`
      if (!e.seen) {
        await add(db, me, e, null, e.action === 'search' ? same : undefined)
        return
      }
      const locked = await inTurn(me, async tx => {
        // Requests sent together all pass the session check: those whose turn comes after the lock stop here.
        const [now] = await tx.select({ locked: user.lockedReason }).from(user).where(eq(user.id, me.id))
        if (!now || now.locked) return true
        await add(tx, me, e, null, same)
        const [{ views, alerted }] = await tx.select({
          views: sql<number>`(count(distinct coalesce(${log.idHash}, ${log.text})) filter (where ${log.seen}))::int`,
          alerted: sql<boolean>`coalesce(bool_or(${log.alert} = 'views'), false)`,
        }).from(log).where(and(eq(log.userId, me.id), gt(log.t, minutesAgo(60))))
        if (views <= UNUSUAL_VIEWS || alerted) return false
        const lock = me.role !== 'admin'
        await add(tx, me, { action: 'alert', text: `اطّلع على ${views} سجلًا خلال ساعة واحدة${lock ? '، فقُفل الحساب تلقائيًا' : ''}. الحد المعتاد أقل من ${UNUSUAL_VIEWS}.` }, 'views')
        if (!lock) return false
        await tx.update(user).set({ lockedReason: 'unusual', lockedAt: new Date() }).where(eq(user.id, me.id))
        await tx.delete(session).where(eq(session.userId, me.id))
        return true
      })
      if (locked) throw new LockedOut()
    },

    /**
     * Counts n records about to be sent, or refuses them all: past the limit nothing more is sent until the time is
     * over, and the admin sees one alert an hour. What is refused is not counted, so trying again costs nothing.
     */
    async spend(me: PublicUser, n: number) {
      if (!n) return
      const max = ROWS[me.role]
      const { rows: [counted] } = await (db as unknown as { execute(q: SQL): Promise<{ rows: unknown[] }> }).execute(sql`insert into app.usage as u (user_id, hour, rows)
        select ${me.id}, date_trunc('hour', now()), ${n}::int
        where (select coalesce(sum(rows), 0) from app.usage where user_id = ${me.id} and hour > ${minutesAgo(24 * 60)}) + ${n}::int <= ${max.day}::int
        on conflict (user_id, hour) do update set rows = u.rows + excluded.rows where u.rows + excluded.rows <= ${max.hour}::int
        returning rows`)
      if (counted) return
      const [now] = await db.select({ rows: usage.rows }).from(usage).where(and(eq(usage.userId, me.id), eq(usage.hour, sql`date_trunc('hour', now())`)))
      const over = (now?.rows ?? 0) + n > max.hour ? `${number(max.hour)} سجل في الساعة` : `${number(max.day)} سجل في 24 ساعة`
      await inTurn(me, tx => add(tx, me, { action: 'alert', text: `بلغ حد السجلات المرسلة إليه (${over})، فأُوقف الإرسال مؤقتًا.` }, 'rows', sql`alert = 'rows' and t > ${minutesAgo(60)}`))
      throw new TooMany(`بلغت الحد المسموح: ${over}. حاول لاحقًا أو راجع مدير النظام.`)
    },

    /** Entries of a period, newest first. */
    read: ({ from, to, user: by, action, id, offset, limit }: LogFilter) => page(and(
      gte(log.t, new Date(from)), lt(log.t, new Date(to)),
      by === undefined ? undefined : eq(log.userId, by), action && eq(log.action, action), id === undefined ? undefined : eq(log.idHash, hash(id)),
    ), offset, limit),
    /** Alerts of the last 30 days. */
    alerts: async () => (await page(and(eq(log.action, 'alert'), gt(log.t, minutesAgo(30 * 24 * 60))), 0, 100)).entries,
    /** «سجل التصدير»: files and prints since a time; the admin sees everyone's, the others their own. */
    files: (me: PublicUser, since: number, offset: number, limit: number) =>
      page(and(isNotNull(log.file), gte(log.t, new Date(since)), can(me.role, 'admin') ? undefined : eq(log.userId, me.id)), offset, limit),
  }

  async function page(where: SQL | undefined, offset: number, limit: number): Promise<LogPage> {
    const kept = and(where, gt(log.t, minutesAgo(KEEP_DAYS * 24 * 60)))
    const [[{ total }], rows] = await Promise.all([
      db.select({ total: count() }).from(log).where(kept),
      db.select().from(log).where(kept).orderBy(desc(log.t), desc(log.seq)).limit(limit).offset(offset),
    ])
    return {
      total,
      // The hash stays here: the screens have no use for it.
      entries: rows.map(r => ({ seq: r.seq, t: r.t.getTime(), user: r.userId, userName: r.userName, action: r.action, text: r.text, idMask: r.idMask, idHash: null, ...(r.file && { file: r.file }) })),
    }
  }
}

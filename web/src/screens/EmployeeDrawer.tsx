// Employee card (Phase 2, task 3): work data, the civil registry link, and why it is or is not linked.
import { BadgeCheck, Briefcase, CircleCheck, CircleX, Copy, ExternalLink, Info, TriangleAlert, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { db } from '../db/client.ts'
import type { EmployeeDetail, EmployeeRow, LinkStatus } from '../db/protocol.ts'
import { formatId } from '../search/search.ts'
import { CopyButton } from '../ui/CopyId.tsx'
import { age } from '../ui/format.ts'
import { Missing } from '../ui/Missing.tsx'
import { copyId } from '../ui/toast.ts'
import { DrawerShell, type DrawerNav } from './DrawerShell.tsx'
import { audit } from '../auth/audit.ts'

const ic = { strokeWidth: 1.75, 'aria-hidden': true } as const

export function LinkBadge({ link }: { link: LinkStatus }) {
  return link === 'linked'
    ? <span className="sm-badge sm-badge--accent"><BadgeCheck size={12} {...ic} />مرتبط</span>
    : <span className="sm-badge sm-badge--warning"><TriangleAlert size={12} {...ic} />غير مرتبط</span>
}

export function EmployeeDrawer(p: DrawerNav & { row: EmployeeRow; onOpenPerson: (id: string) => void }) {
  return (
    <DrawerShell label="بطاقة الموظف" crumb="الموظفون" {...p}>
      <Card key={p.row.rid} row={p.row} onOpenPerson={p.onOpenPerson} />
    </DrawerShell>
  )
}

function Card({ row, onOpenPerson }: { row: EmployeeRow; onOpenPerson: (id: string) => void }) {
  const [detail, setDetail] = useState<EmployeeDetail | null>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const name = [row.first, row.father, row.grand, row.family].filter(Boolean).join(' ')
  useEffect(() => nameRef.current?.focus(), [])
  useEffect(() => audit('view', `${name || 'موظف بلا اسم'} · موظف${row.eid ? ` ${row.eid}` : ''}`, row.id), [name, row.eid, row.id])
  useEffect(() => {
    let live = true
    db.employee(row.rid).then(d => { if (live) setDetail(d) }, () => {})
    return () => { live = false }
  }, [row.rid])

  const person = detail?.person ?? null
  const years = row.start ? age(row.start) : null
  const place = person && [person.gov, person.area].filter(Boolean).join(' · ')

  return (
    <>
      <div className="sm-drawer__head">
        <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
          <span className="sm-avatar sm-avatar--lg sm-avatar--accent" aria-hidden="true">{row.first?.[0] ?? '؟'}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
            <h2 ref={nameRef} tabIndex={-1} className="sm-drawer__name" style={{ outline: 'none' }}>{name || <Missing />}</h2>
            <div className="sm-idline">
              {row.eid
                ? <span className="sm-idchip"><span className="sm-mono">{row.eid}</span><CopyButton id={row.eid} what="eid" /></span>
                : <span className="sm-badge">بلا رقم وظيفي</span>}
              <LinkBadge link={row.link} />
            </div>
          </div>
        </div>
        {person && row.link === 'linked' && (
          <div className="sm-xref">
            <span className="sm-xref__icon"><UserRound size={16} {...ic} /></span>
            <div style={{ flex: 1, lineHeight: '18px' }}>
              <b>السجل المدني</b><br />
              هوية <span className="sm-mono">{formatId(person.id)}</span>{place && <> · {place}</>}
            </div>
            <button type="button" className="sm-btn sm-btn--sm" onClick={() => onOpenPerson(person.id)}>فتح<ExternalLink size={14} {...ic} /></button>
          </div>
        )}
      </div>

      <div className="sm-drawer__body drawer-fade">
        <section>
          <h3 className="sm-section-title"><Briefcase size={14} {...ic} />بيانات العمل</h3>
          <dl className="sm-dl">
            <dt>العمل</dt><dd>{row.job ?? <Missing />}</dd>
            <dt>الدرجة</dt><dd>{row.grade ?? <Missing />}</dd>
            <dt>مكان العمل</dt><dd>{row.workplace ?? <Missing />}</dd>
            <dt>تاريخ بداية العمل</dt><dd>{row.start ? <><span className="sm-mono">{row.start}</span>{years && <> · {years}</>}</> : <Missing />}</dd>
            <dt>الرقم الوظيفي</dt><dd>{row.eid ? <span className="sm-mono">{row.eid}</span> : <Missing />}</dd>
          </dl>
        </section>
        <section aria-busy={!detail}>
          <h3 className="sm-section-title"><BadgeCheck size={14} {...ic} />التحقق من الربط</h3>
          {detail ? <Checks detail={detail} /> : <span className="sm-skel" style={{ width: 240 }} />}
          <p className="caption" style={{ color: 'var(--ink-subtle)', margin: 'var(--space-2) 0 0' }}>
            يُربط الموظف بالسجل المدني عند تطابق رقم الهوية والاسم الأول.
          </p>
        </section>
      </div>

      <div className="sm-drawer__foot">
        {person && (
          <button type="button" className="sm-btn sm-btn--primary" onClick={() => onOpenPerson(person.id)}>
            <UserRound size={16} {...ic} />فتح السجل المدني
          </button>
        )}
        {row.eid && (
          <button type="button" className="sm-btn" onClick={async e => { if (await copyId(row.eid!, e.currentTarget.closest('.sm-drawer')?.querySelector('.sm-idchip .sm-mono'), 'eid')) audit('copy', `الرقم الوظيفي ${row.eid}`) }}>
            <Copy size={16} {...ic} />نسخ الرقم الوظيفي
          </button>
        )}
      </div>
    </>
  )
}

type Check = { ok: boolean | null; text: React.ReactNode }

function Checks({ detail: { employee: e, person } }: { detail: EmployeeDetail }) {
  const id = e.id ? <span className="sm-mono">{formatId(e.id)}</span> : null
  const checks: Check[] = []
  if (e.link === 'no-id') checks.push({ ok: false, text: 'رقم الهوية غير مسجّل في قائمة الموظفين' })
  else if (e.link === 'not-found') checks.push({ ok: false, text: <>رقم الهوية {id} غير موجود في السجل المدني</> })
  else checks.push({ ok: true, text: <>رقم الهوية {id} موجود في السجل المدني</> })
  if (e.link === 'linked') checks.push({ ok: true, text: 'الاسم الأول مطابق' })
  if (e.link === 'name-mismatch') checks.push({ ok: false, text: <>الاسم الأول مختلف: «{person?.first ?? '—'}» في السجل المدني</> })
  if (person?.dob && e.dob) {
    checks.push(person.dob === e.dob
      ? { ok: true, text: 'تاريخ الميلاد مطابق' }
      : { ok: null, text: 'تاريخ الميلاد مختلف (للعلم، لا يدخل في الربط)' })
  }
  return (
    <ul className="sm-household" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {checks.map((c, i) => (
        <li key={i} className="sm-hh" style={{ cursor: 'default' }}>
          <span style={{ display: 'flex', color: c.ok ? 'var(--success)' : c.ok === false ? 'var(--danger)' : 'var(--info)' }}>
            {c.ok ? <CircleCheck size={16} {...ic} /> : c.ok === false ? <CircleX size={16} {...ic} /> : <Info size={16} {...ic} />}
          </span>
          <span className="sm-sr">{c.ok ? 'مطابق: ' : c.ok === false ? 'غير مطابق: ' : 'ملاحظة: '}</span>
          <span>{c.text}</span>
        </li>
      ))}
    </ul>
  )
}

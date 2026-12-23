// Employee card (Phase 2, task 3): work data, the civil registry link, and why it is or is not linked.
import { CheckCircleIcon, InfoIcon, XCircleIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { db } from '../db/client.ts'
import type { EmployeeDetail, EmployeeRow, LinkStatus } from '../db/protocol.ts'
import { IdText } from '../ui/IdText.tsx'
import { CopyButton } from '../ui/CopyId.tsx'
import { age } from '../ui/format.ts'
import { Missing } from '../ui/Missing.tsx'
import { copyId } from '../ui/toast.ts'
import { DrawerShell, type DrawerNav } from './DrawerShell.tsx'

const ic = { 'aria-hidden': true } as const

export function LinkBadge({ link }: { link: LinkStatus }) {
  return link === 'linked'
    ? <span style={{ color: 'var(--ink-muted)' }}>مرتبط</span>
    : <span className="sm-badge sm-badge--warning">غير مرتبط</span>
}

export function EmployeeDrawer(p: DrawerNav & { row: EmployeeRow; onOpenPerson: (id: string) => void }) {
  return (
    <DrawerShell label="بطاقة الموظف" {...p}>
      <Card key={p.row.rid} row={p.row} onOpenPerson={p.onOpenPerson} />
    </DrawerShell>
  )
}

function Card({ row, onOpenPerson }: { row: EmployeeRow; onOpenPerson: (id: string) => void }) {
  const [detail, setDetail] = useState<EmployeeDetail | null>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const name = [row.first, row.father, row.grand, row.family].filter(Boolean).join(' ')
  useEffect(() => nameRef.current?.focus(), [])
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h2 ref={nameRef} tabIndex={-1} className="sm-drawer__name" style={{ outline: 'none' }}>{name || <Missing />}</h2>
          <div className="sm-idline">
            {row.eid
              ? <span className="sm-idchip"><span className="sm-mono">{row.eid}</span><CopyButton id={row.eid} what="eid" /></span>
              : <span className="sm-badge">بلا رقم وظيفي</span>}
            <LinkBadge link={row.link} />
          </div>
        </div>
        {person && row.link === 'linked' && (
          <div className="sm-xref">
            <div style={{ flex: 1, lineHeight: '18px' }}>
              <b>السجل المدني</b><br />
              هوية <IdText id={person.id} />{place && <> · {place}</>}
            </div>
          </div>
        )}
      </div>

      <div className="sm-drawer__body drawer-fade">
        <section>
          <h3 className="sm-section-title">بيانات العمل</h3>
          <dl className="sm-dl">
            <dt>العمل</dt><dd>{row.job ?? <Missing />}</dd>
            <dt>الدرجة</dt><dd>{row.grade ?? <Missing />}</dd>
            <dt>مكان العمل</dt><dd>{row.workplace ?? <Missing />}</dd>
            <dt>تاريخ بداية العمل</dt><dd>{row.start ? <><span className="sm-mono">{row.start}</span>{years && <> · {years}</>}</> : <Missing />}</dd>
          </dl>
        </section>
        <section aria-busy={!detail}>
          <h3 className="sm-section-title">التحقق من الربط</h3>
          {detail ? <Checks detail={detail} /> : <span className="sm-skel" style={{ width: 240 }} />}
        </section>
      </div>

      <div className="sm-drawer__foot">
        {person && (
          <button type="button" className="sm-btn sm-btn--primary" onClick={() => onOpenPerson(person.id)}>
            فتح السجل المدني
          </button>
        )}
        {row.eid && (
          <button type="button" className="sm-btn" onClick={async e => { if (await copyId(row.eid!, e.currentTarget.closest('.sm-drawer')?.querySelector('.sm-idchip .sm-mono'), 'eid')) db.logCopy(`الرقم الوظيفي ${row.eid}`) }}>
            نسخ الرقم الوظيفي
          </button>
        )}
      </div>
    </>
  )
}

type Check = { ok: boolean | null; text: React.ReactNode }

function Checks({ detail: { employee: e, person } }: { detail: EmployeeDetail }) {
  const id = e.id ? <IdText id={e.id} /> : null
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
    <ul className="sm-household" style={{ listStyle: 'none', margin: 0, padding: 0, border: 0 }}>
      {checks.map((c, i) => (
        <li key={i} className="sm-hh" style={{ cursor: 'default', padding: '5px 0', border: 0, background: 'none' }}>
          <span style={{ display: 'flex', color: c.ok ? 'var(--success)' : c.ok === false ? 'var(--danger)' : 'var(--info)' }}>
            {c.ok ? <CheckCircleIcon size={16} {...ic} /> : c.ok === false ? <XCircleIcon size={16} {...ic} /> : <InfoIcon size={16} {...ic} />}
          </span>
          <span className="sm-sr">{c.ok ? 'مطابق: ' : c.ok === false ? 'غير مطابق: ' : 'ملاحظة: '}</span>
          <span>{c.text}</span>
        </li>
      ))}
    </ul>
  )
}

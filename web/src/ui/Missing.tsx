/** حقل غير مسجّل: «—» بلون ink-subtle مع نص لقارئ الشاشة (المواصفات، الحالات الحدّية). */
export const Missing = ({ label = 'غير مسجّل' }: { label?: string }) => (
  <span style={{ color: 'var(--ink-subtle)' }}><span aria-hidden="true">—</span><span className="sm-sr">{label}</span></span>
)

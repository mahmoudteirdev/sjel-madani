// Step 0 check page: confirms fonts, tokens, RTL and Latin-in-Arabic isolation.
// Replaced by the real home screen in step 4.
function App() {
  return (
    <main style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)', justifyItems: 'start' }}>
      <h1 className="title-lg" style={{ margin: 0 }}>سجل مدني</h1>
      <p className="body" style={{ margin: 0 }}>
        رقم الهوية <span className="sm-mono">401 237 958</span> · عدد السجلات{' '}
        <span className="sm-num">3,559,320</span>
      </p>
      <span className="sm-status"><span className="sm-status__dot" />الفهرس جاهز</span>
      <button type="button" className="sm-btn sm-btn--primary">بحث</button>
    </main>
  )
}

export default App

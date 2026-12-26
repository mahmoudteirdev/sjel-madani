// What stands in for a screen while its file is on its way, or when it did not come.
import { Component, type ReactNode } from 'react'
import { Empty } from '../ui/Pager.tsx'

export const ScreenLoading = () => (
  <main className="app-page family-page" aria-busy="true">
    <span className="sm-skel" style={{ width: 200, height: 28 }} />
    <span className="sm-skel" style={{ width: '100%', height: 240 }} />
  </main>
)

/** Without a connection the file cannot come; after a new version is published, the old one is gone. Loading the page again settles both. */
export class ScreenError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="app-page family-page">
        <Empty title="تعذّر فتح الصفحة" text="تحقق من الإنترنت ثم أعد تحميل الصفحة. إن صدر تحديث للموقع، فإعادة التحميل تجلبه.">
          <button type="button" className="sm-btn sm-btn--primary" onClick={() => location.reload()}>إعادة التحميل</button>
        </Empty>
      </main>
    )
  }
}

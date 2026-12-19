/** 进入作品后的占位页：实时建模页接入前使用，只留返回按钮。 */
export function BuildPlaceholder({ onBack }: { onBack: () => void }) {
  return (
    <div className="screen screen--build">
      <header className="build-head">
        <button type="button" className="back" onClick={onBack} aria-label="返回作品列表">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
        </button>
      </header>
      <section className="stage" aria-hidden="true" />
    </div>
  )
}

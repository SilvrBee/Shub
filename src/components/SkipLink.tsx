export function focusMainContent(
  doc: Pick<Document, 'getElementById'> | undefined =
    typeof document !== 'undefined' ? document : undefined
): boolean {
  const mainEl = doc?.getElementById('main-content') as
    | (HTMLElement & { scrollIntoView?: (arg?: ScrollIntoViewOptions) => void })
    | null
    | undefined;
  if (!mainEl) return false;
  if (typeof mainEl.focus === 'function') {
    mainEl.focus();
  }
  if (typeof mainEl.scrollIntoView === 'function') {
    mainEl.scrollIntoView({ block: 'start' });
  }
  return true;
}

export function SkipLink() {
  return (
    <a
      href="#main-content"
      onClick={(e) => {
        e.preventDefault();
        focusMainContent();
      }}
      className="cadence-skip-link"
    >
      Skip to main content
    </a>
  );
}

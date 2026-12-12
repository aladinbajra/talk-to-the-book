import { useEffect, useRef, useState } from 'react'
import { api, passageLocation } from '../services/api'

function passageURL(bookPath, { search = '', saved = false, offset = 0, limit = 8 } = {}) {
  const params = new URLSearchParams({ offset, limit })
  if (search) params.set('q', search)
  if (saved) params.set('saved', 'true')
  return `${bookPath}/passages?${params}`
}

function PassageText({ text, search, preview = false }) {
  if (!search) return text
  const expression = new RegExp(`(${search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'giu')
  const match = expression.exec(text)
  if (!match) return text
  const start = preview ? Math.max(0, match.index - 40) : 0
  const sample = start ? `…${text.slice(start)}` : text
  return sample.split(expression).map((part, index) => index % 2 ? <mark key={index}>{part}</mark> : part)
}

function PassageList({ bookPath, search, saved, onSelect }) {
  const [passages, setPassages] = useState([])
  const [offset, setOffset] = useState(0)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [page, setPage] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    api(passageURL(bookPath, { search, saved, offset }), { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return
        setPassages(previous => offset === 0 ? data.passages : [...previous, ...data.passages])
        setPage(data.next_offset)
        setBusy(false)
      })
      .catch(failure => {
        if (!controller.signal.aborted) {
          setError(failure.message)
          setBusy(false)
        }
      })
    return () => controller.abort()
  }, [attempt, bookPath, offset, saved, search])

  return <>
    {busy && <p className="thinking" role="status"><span className="spinner" />Loading passages…</p>}
    {error && <div className="notice error" role="alert"><p>{error}</p><button className="text-button"
      onClick={() => { setBusy(true); setError(''); setAttempt(value => value + 1) }}>Try again</button></div>}
    {!busy && !error && !passages.length && <div className="reader-empty">
      <h3>{saved ? 'No saved passages yet' : 'No matching passages'}</h3>
      <p>{saved ? 'Open a passage to save it with an optional note.' : 'Try a shorter phrase or a different keyword.'}</p>
    </div>}
    <ul className="passage-results">
      {passages.map(passage => <li key={passage.chunk_id}>
        <button className="passage-result" onClick={() => onSelect(passage.chunk_id)}>
          <span className="passage-result-heading">{passageLocation(passage)} <span aria-hidden="true">↗</span></span>
          <span className="passage-preview"><PassageText text={passage.text} search={search} preview /></span>
          {passage.highlight?.note && <span className="passage-note-preview">{passage.highlight.note}</span>}
        </button>
      </li>)}
    </ul>
    {page !== null && !error && <button className="button secondary passage-more" disabled={busy}
      onClick={() => { setBusy(true); setOffset(page) }}>More passages</button>}
  </>
}

function PassageDetail({ bookPath, chunkId, selection, search, onBack, onChange }) {
  const [passage, setPassage] = useState(null)
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [attempt, setAttempt] = useState(0)
  const heading = useRef(null)
  const action = useRef(null)
  const path = `${bookPath}/passages/${encodeURIComponent(chunkId)}`

  useEffect(() => {
    const controller = new AbortController()
    api(path, { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return
        setPassage(data)
        setNote(data.highlight?.note || '')
        setSaved(Boolean(data.highlight))
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => {
      controller.abort()
      action.current?.abort()
    }
  }, [attempt, path])

  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [passage, selection])

  const update = async remove => {
    if (action.current) return
    const controller = new AbortController()
    action.current = controller
    setBusy(true)
    setStatus('')
    setError('')
    try {
      const data = await api(`${path}/highlight`, remove
        ? { method: 'DELETE', signal: controller.signal }
        : { method: 'PUT', body: JSON.stringify({ note }), signal: controller.signal })
      if (controller.signal.aborted) return
      setSaved(!remove)
      setNote(remove ? '' : data.note)
      setStatus(remove ? 'Highlight removed.' : 'Highlight saved.')
      onChange()
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      action.current = null
    }
  }

  return <div className="passage-detail">
    <button className="text-button" onClick={onBack}>← Back to passages</button>
    {!passage && !error && <p className="thinking" role="status"><span className="spinner" />Opening passage…</p>}
    {passage && <>
      <h3 ref={heading} tabIndex={-1}>{passageLocation(passage)}</h3>
      <blockquote><PassageText text={passage.text} search={search} /></blockquote>
      <form className="highlight-form" onSubmit={event => { event.preventDefault(); void update(false) }}>
        <label htmlFor="passage-note">Your note <span>(optional)</span></label>
        <textarea id="passage-note" placeholder="What do you want to remember?" rows={3} maxLength={4000} disabled={busy} value={note}
          onChange={event => { setNote(event.target.value); setStatus('') }} />
        <div className="inline-actions">
          <button type="submit" className="button primary" disabled={busy}>{saved ? 'Update highlight' : 'Save highlight'}</button>
          {saved && <button type="button" className="text-button danger" disabled={busy} onClick={() => void update(true)}>Remove highlight</button>}
        </div>
      </form>
      {status && <p className="saved-status" role="status">{status}</p>}
    </>}
    {error && <div className="notice error" role="alert"><p>{error}</p>{!passage && <button className="text-button"
      onClick={() => { setError(''); setAttempt(value => value + 1) }}>Try again</button>}</div>}
  </div>
}

export default function Passages({ book, bookPath, selection, onSelect }) {
  const [saved, setSaved] = useState(false)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [revision, setRevision] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [exportMessage, setExportMessage] = useState('')
  const exportRequest = useRef(null)
  const content = useRef(null)
  const chunkId = selection?.chunkId

  useEffect(() => () => exportRequest.current?.abort(), [])
  useEffect(() => { content.current.scrollTop = 0 }, [selection, saved, term])

  const exportHighlights = async () => {
    if (exportRequest.current) return
    const controller = new AbortController()
    exportRequest.current = controller
    setExporting(true)
    setExportMessage('')
    try {
      const title = book.title || 'Untitled book'
      const lines = [`# ${title}`, '', '## Highlights', '']
      let offset = 0
      const seen = new Set()
      while (offset !== null) {
        const data = await api(passageURL(bookPath, { saved: true, offset, limit: 30 }), { signal: controller.signal })
        for (const passage of data.passages) {
          if (seen.has(passage.chunk_id)) continue
          seen.add(passage.chunk_id)
          lines.push(`### ${passageLocation(passage)}`, '', ...passage.text.split('\n').map(line => `> ${line}`), '')
          if (passage.highlight?.note) lines.push(passage.highlight.note, '')
        }
        offset = data.next_offset
      }
      if (controller.signal.aborted) return
      if (!seen.size) {
        setExportMessage('Save a passage before exporting.')
        return
      }
      const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `${title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 80) || 'book'}-highlights.md`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportMessage('Highlights exported.')
    } catch (failure) {
      if (!controller.signal.aborted) setExportMessage(failure.message)
    } finally {
      if (!controller.signal.aborted) setExporting(false)
      exportRequest.current = null
    }
  }

  return <aside id="passages-pane" className="reader-pane" aria-label="Passages and notes">
    <div className="pane-heading"><div><h2>Passages &amp; notes</h2><p>Read the text and keep what matters to you</p></div></div>
    <div className="reader-tabs" role="group" aria-label="Passage view">
      <button aria-pressed={!saved} onClick={() => { setSaved(false); onSelect(null) }}>Browse</button>
      <button aria-pressed={saved} onClick={() => { setSaved(true); onSelect(null) }}>Saved</button>
    </div>
    <div className="reader-content" ref={content}>
      {chunkId ? <PassageDetail key={chunkId} bookPath={bookPath} chunkId={chunkId} selection={selection} search={saved ? '' : term}
        onBack={() => onSelect(null)} onChange={() => setRevision(value => value + 1)} /> : <>
        {saved ? <div className="export-row">
          <button className="button secondary" disabled={exporting} onClick={() => void exportHighlights()}>{exporting ? 'Exporting…' : 'Export highlights'}</button>
          {exportMessage && <p role="status">{exportMessage}</p>}
        </div> : <form className="passage-search" onSubmit={event => { event.preventDefault(); setTerm(search.trim()) }}>
          <label htmlFor="passage-search" className="sr-only">Search book text</label>
          <input id="passage-search" type="search" value={search} onChange={event => setSearch(event.target.value)} maxLength={200} placeholder="Find a word or phrase" />
          <button className="button secondary" type="submit">Search</button>
          {term && <button className="text-button" type="button" onClick={() => { setTerm(''); setSearch('') }}>Clear search</button>}
        </form>}
        <PassageList key={JSON.stringify([saved, saved ? '' : term, revision])} bookPath={bookPath} search={saved ? '' : term} saved={saved} onSelect={onSelect} />
      </>}
    </div>
  </aside>
}

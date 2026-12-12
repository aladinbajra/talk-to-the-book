import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, statusLabels } from '../services/api'
import Conversation from './Conversation'
import Passages from './Passages'

export default function BookWorkspace({ bookId }) {
  const [book, setBook] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState('conversation')
  const [selection, setSelection] = useState(null)
  const bookPath = `/books/${encodeURIComponent(bookId)}`

  useEffect(() => {
    const controller = new AbortController()
    api(bookPath, { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) setBook(data)
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure.message)
      })
    return () => controller.abort()
  }, [attempt, bookPath])

  const selectPassage = chunkId => {
    setSelection(chunkId ? { chunkId } : null)
    setView('passages')
  }

  return <div className="reading-workspace">
    <header className="reading-header">
      <Link href="/" shallow className="text-button">← My library</Link>
      {book && <div className="reading-title">
        <span className="reading-format">{book.file_format?.toUpperCase() || 'BOOK'}</span>
        <div><h1>{book.title || 'Untitled book'}</h1>{book.author && <p>{book.author}</p>}</div>
      </div>}
    </header>
    {error && <div className="notice error" role="alert">
      <p>{error}</p>
      <button className="text-button" onClick={() => { setError(''); setAttempt(value => value + 1) }}>Try again</button>
    </div>}
    {!book && !error && <p className="thinking" role="status"><span className="spinner" />Opening book…</p>}
    {book && book.ingest_status !== 'ready' && <div className="empty-state">
      <h2>{statusLabels[book.ingest_status] || 'Book unavailable'}</h2>
      <p>Open your library to check processing progress or retry.</p>
    </div>}
    {book?.ingest_status === 'ready' && <>
      <nav aria-label="Reading workspace" className="reading-switch">
        <button aria-controls="conversation-pane" aria-pressed={view === 'conversation'} onClick={() => setView('conversation')}>Conversation</button>
        <button aria-controls="passages-pane" aria-pressed={view === 'passages'} onClick={() => setView('passages')}>Passages &amp; notes</button>
      </nav>
      <div className="reading-columns" data-view={view}>
        <Conversation book={book} bookPath={bookPath} onOpenPassage={selectPassage} />
        <Passages book={book} bookPath={bookPath} selection={selection} onSelect={selectPassage} />
      </div>
    </>}
  </div>
}

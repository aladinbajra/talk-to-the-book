import { useEffect, useRef, useState } from 'react'
import { api, passageLocation } from '../services/api'

const starters = [
  'What are the main ideas in this book?',
  'Summarize the opening chapter.',
  'Which passages explain the central theme?',
]

function Answer({ response, onOpenPassage }) {
  const sources = response.source_details || []
  const unknown = response.answer === 'UNKNOWN IN BOOK'
  const text = unknown
    ? 'I couldn’t find a passage that answers this question. Try a specific name, term, or chapter.'
    : response.answer
  return <article className="message assistant">
    <div className="message-label">{response.style_score === 'passages' ? 'Passage matches' : 'Answer'}</div>
    <p className="message-body">{text.split(/(\[\d+\])/).map((part, index) => {
      const number = /^\[(\d+)\]$/.exec(part)?.[1]
      const source = number && sources[Number(number) - 1]
      return source ? <button className="inline-source" key={index} type="button"
        aria-label={`Open source ${number}: ${passageLocation(source)}`}
        onClick={() => onOpenPassage(source.chunk_id)}>{number}</button> : part
    })}</p>
    {sources.length > 0 && <div className="source-passages">
      <h4 className="source-heading">Sources <span>{sources.length}</span></h4>
      {sources.map((source, position) => <details key={source.chunk_id}>
        <summary><span className="citation-number">{position + 1}</span>{passageLocation(source)}<span aria-hidden="true">＋</span></summary>
        <blockquote>{source.excerpt}</blockquote>
        <button className="text-button source-open" onClick={() => onOpenPassage(source.chunk_id)}>Read full passage <span aria-hidden="true">↗</span></button>
      </details>)}
    </div>}
    {response.sources?.length > 0 && sources.length === 0 && <div className="source-passages">
      <h4 className="source-heading">Sources</h4>
      {response.sources.map((chunkId, position) => <button className="text-button legacy-source" key={chunkId} onClick={() => onOpenPassage(chunkId)}>Read source {position + 1}</button>)}
    </div>}
  </article>
}

export default function Conversation({ book, bookPath, onOpenPassage }) {
  const [turns, setTurns] = useState([])
  const [cursor, setCursor] = useState(null)
  const [historyStatus, setHistoryStatus] = useState({ busy: true, error: '' })
  const [input, setInput] = useState('')
  const [style, setStyle] = useState('concise')
  const [pending, setPending] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const list = useRef(null)
  const askRequest = useRef(null)
  const historyRequest = useRef(null)
  const scroll = useRef(null)
  const generated = book.answer_mode !== 'passages'

  useEffect(() => {
    const container = list.current
    if (scroll.current === 'bottom') container.scrollTop = container.scrollHeight
    else if (scroll.current !== null) container.scrollTop += container.scrollHeight - scroll.current
    scroll.current = null
  }, [turns, pending, loading])

  useEffect(() => {
    const controller = new AbortController()
    historyRequest.current = controller
    api(`${bookPath}/history`, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return
      scroll.current = 'bottom'
      setTurns(data.turns)
      setCursor(data.next_cursor)
      setHistoryStatus({ busy: false, error: '' })
    }).catch(failure => {
      if (!controller.signal.aborted) setHistoryStatus({ busy: false, error: failure.message })
    })
    return () => {
      historyRequest.current?.abort()
      askRequest.current?.abort()
    }
  }, [bookPath])

  const loadHistory = async (before = null) => {
    if (historyRequest.current && !historyRequest.current.signal.aborted && historyStatus.busy) return
    const controller = new AbortController()
    historyRequest.current = controller
    setHistoryStatus({ busy: true, error: '' })
    try {
      const page = await api(`${bookPath}/history${before ? `?before=${encodeURIComponent(before)}` : ''}`, { signal: controller.signal })
      if (controller.signal.aborted) return
      scroll.current = before ? list.current.scrollHeight : 'bottom'
      setTurns(previous => before ? [...page.turns, ...previous] : page.turns)
      setCursor(page.next_cursor)
      setHistoryStatus({ busy: false, error: '' })
    } catch (failure) {
      if (!controller.signal.aborted) setHistoryStatus({ busy: false, error: failure.message })
    }
  }

  const send = async (question, retry = false) => {
    question = question.trim()
    if (!question || question.length > 4000 || askRequest.current || historyStatus.busy || (pending && !retry)) return
    const current = retry ? pending : { question, id: globalThis.crypto?.randomUUID?.(), style }
    const controller = new AbortController()
    askRequest.current = controller
    scroll.current = 'bottom'
    setPending(current)
    setInput('')
    setLoading(true)
    setError('')
    try {
      const response = await api('/query', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          book_id: book.book_id,
          request_id: current.id,
          question,
          options: { style: current.style },
          history: turns.slice(-5).map(turn => ({ user: turn.question, assistant: turn.response.answer.slice(0, 12000) })),
        }),
      })
      if (controller.signal.aborted) return
      scroll.current = 'bottom'
      setTurns(previous => [...previous, { query_id: response.query_id, question, response }])
      setPending(null)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
      askRequest.current = null
    }
  }

  const canAsk = !historyStatus.busy && (!historyStatus.error || turns.length > 0) && !pending
  return <section id="conversation-pane" className="conversation-pane" aria-label="Conversation">
    <div className="pane-heading">
      <div><h2>Conversation</h2><p>{generated ? 'Answers with book citations' : 'Find relevant passages in your book'}</p></div>
      {generated && <label className="answer-style"><span className="sr-only">Answer style</span>
        <select value={style} onChange={event => setStyle(event.target.value)}>
          <option value="concise">Concise</option><option value="detailed">Detailed</option><option value="voice">Book’s tone</option>
        </select>
      </label>}
    </div>
    <div ref={list} className="chat-messages" role="log" aria-label="Messages" aria-live="polite">
      {cursor && <button className="text-button older-questions" disabled={historyStatus.busy || loading} onClick={() => void loadHistory(cursor)}>Load earlier questions</button>}
      {historyStatus.busy && <p className="thinking" role="status"><span className="spinner" />Loading questions…</p>}
      {historyStatus.error && <div className="notice error" role="alert"><p>{historyStatus.error}</p><button className="text-button" onClick={() => void loadHistory(cursor)}>Retry history</button></div>}
      {!turns.length && !pending && !historyStatus.busy && !historyStatus.error && <div className="chat-welcome">
        <div className="chat-flower" aria-hidden="true">✳</div>
        <h3>Ask your book</h3>
        <div className="starter-questions">{starters.map(question => <button key={question} onClick={() => void send(question)}>{question}<span aria-hidden="true">↗</span></button>)}</div>
      </div>}
      {turns.map((turn, index) => <div key={turn.query_id || index} className="conversation-turn">
        <article className="message user"><div className="message-label">You</div><p className="message-body">{turn.question}</p></article>
        <Answer response={turn.response} onOpenPassage={onOpenPassage} />
      </div>)}
      {pending && <article className="message user"><div className="message-label">You</div><p className="message-body">{pending.question}</p></article>}
      {loading && <div className="thinking" role="status"><span className="spinner" />Looking through the book…</div>}
      {error && <div className="notice error" role="alert" aria-label="Question failed">
        <p>{error}</p>
        <div className="inline-actions">
          <button className="text-button" onClick={() => void send(pending.question, true)}>Retry this question</button>
          <button className="text-button" onClick={() => { setPending(null); setError(''); setInput(pending.question) }}>Edit question</button>
        </div>
      </div>}
    </div>
    <form className="chat-composer" onSubmit={event => { event.preventDefault(); void send(input) }}>
      <label className="sr-only" htmlFor="question">Ask a question about this book</label>
      <textarea id="question" value={input} maxLength={4000} rows={2} onChange={event => setInput(event.target.value)}
        placeholder="Ask a question about this book…" disabled={!canAsk}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            void send(input)
          }
        }} />
      <button type="submit" className="send-button" aria-label="Send question" disabled={!canAsk || !input.trim()}>↑</button>
      <div className="composer-footer"><span>Shift + Enter for a new line</span><span>{input.length}/4000</span></div>
    </form>
  </section>
}

import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import BookWorkspace from '../components/BookWorkspace'
import Library from '../components/Library'
import UploadBook from '../components/UploadBook'

export default function Home() {
  const router = useRouter()
  const bookId = typeof router.query.book === 'string' ? router.query.book : null
  const view = bookId ? 'book' : router.query.view === 'upload' ? 'upload' : 'books'
  const goTo = query => router.push({ pathname: '/', query }, undefined, { shallow: true })
  const openBook = book => void goTo({ book: book.book_id })

  return <>
    <Head>
      <title>Talk to the Book | Reading workspace</title>
      <meta name="description" content="Ask questions about your books, read the source passages, and keep your highlights and notes together." />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
    </Head>
    <a className="skip-link" href="#workspace">Skip to content</a>
    <div className={`app-shell ${view === 'book' ? 'reading-shell' : ''}`}>
      <aside className="sidebar">
        <Link href="/" shallow className="brand">
          <span className="brand-mark" aria-hidden="true">b.</span>
          <span>Talk to<br /><strong>the Book</strong></span>
        </Link>
        <nav aria-label="Main navigation">
          <Link href="/" shallow className={`nav-item ${view === 'books' ? 'active' : ''}`} aria-current={view === 'books' ? 'page' : undefined}>
            <span aria-hidden="true">▤</span> My library
          </Link>
          <Link href="/?view=upload" shallow className={`nav-item ${view === 'upload' ? 'active' : ''}`} aria-current={view === 'upload' ? 'page' : undefined}>
            <span aria-hidden="true">＋</span> Add a book
          </Link>
        </nav>
      </aside>
      <div className="main-column">
        <main id="workspace" className={`workspace ${view === 'book' ? 'chat-workspace' : ''}`}>
          {view === 'books' && <Library onSelectBook={openBook} onUpload={() => void goTo({ view: 'upload' })} />}
          {view === 'upload' && <UploadBook onUploadComplete={() => void goTo({})} onBack={() => void goTo({})} />}
          {view === 'book' && <BookWorkspace key={bookId} bookId={bookId} />}
        </main>
      </div>
    </div>
  </>
}

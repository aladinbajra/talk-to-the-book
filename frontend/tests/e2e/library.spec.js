const { expect, test } = require('@playwright/test')
const { readFile } = require('node:fs/promises')

const readyBook = { book_id: 'ready-book', title: 'A Small Garden', author: 'A. Reader', file_format: 'txt', total_words: 18000, ingest_status: 'ready', question_count: 2, last_used: '2026-01-01T00:00:00Z', answer_mode: 'generated' }
const excerpt = 'Healthy soil helps the roots develop and retain water.'
const source = { chunk_id: 'passage-1', chapter: 2, start_loc: 'word_34', excerpt }
const passage = { ...source, text: `${excerpt} Compost adds nutrients as it breaks down.` }

test.beforeEach(async ({ page }) => {
  let books = [readyBook]
  let turns = []
  let highlight = null
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (path.endsWith('/books')) return route.fulfill({ json: { books } })
    if (path.endsWith('/books/ready-book')) return route.fulfill({ json: readyBook })
    if (path.endsWith('/history')) return route.fulfill({ json: { turns, next_cursor: null } })
    if (path.endsWith('/passages')) {
      const term = url.searchParams.get('q')?.toLowerCase()
      const included = !(term && !passage.text.toLowerCase().includes(term)) && (!url.searchParams.get('saved') || highlight)
      return route.fulfill({ json: { passages: included ? [{ ...passage, highlight }] : [], next_offset: null } })
    }
    if (path.endsWith('/passages/passage-1')) return route.fulfill({ json: { ...passage, highlight } })
    if (path.endsWith('/highlight')) {
      if (route.request().method() === 'DELETE') {
        highlight = null
        return route.fulfill({ status: 204 })
      }
      highlight = route.request().postDataJSON()
      return route.fulfill({ json: highlight })
    }
    if (path.endsWith('/upload')) {
      expect(route.request().postData()).toContain('name="user_consent"')
      expect(route.request().postData()).toContain('true')
      books = [...books, { book_id: 'new-book', title: 'new-book.txt', ingest_status: 'uploaded', file_format: 'txt' }]
      return route.fulfill({ json: { book_id: 'new-book' } })
    }
    if (path.endsWith('/ingest/start')) { books = books.map(book => book.book_id === 'new-book' ? { ...book, ingest_status: 'parsing' } : book); return route.fulfill({ json: { status: 'started' } }) }
    if (path.endsWith('/query')) {
      const body = route.request().postDataJSON()
      const response = { query_id: body.request_id || 'query-1', answer: 'Healthy soil helps roots retain water. [1]', sources: ['passage-1'], source_details: [source], confidence: .9 }
      turns = [...turns, { query_id: response.query_id, question: body.question, response }]
      return route.fulfill({ json: response })
    }
    if (path.endsWith('/delete_book')) { books = []; return route.fulfill({ json: { success: true } }) }
    return route.fulfill({ status: 404, json: { detail: 'Not found' } })
  })
})

test('library search and filters recover from no matches', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'A Small Garden', level: 3 })).toBeVisible()
  const search = page.getByRole('searchbox', { name: 'Search your books' })
  await search.fill('no such book')
  await expect(page.getByText('A little more room to look.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search & filters' }).click()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Open conversation' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('upload requires consent and then opens the processing library', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add a book', exact: true }).first().click()
  await page.getByLabel('Choose a book file').setInputFiles({ name: 'new-book.txt', mimeType: 'text/plain', buffer: Buffer.from('Chapter 1\nA short book about plants.') })
  const submit = page.getByRole('button', { name: 'Add to my library' })
  await expect(submit).toBeDisabled()
  await page.getByRole('checkbox').check()
  await submit.click()
  await expect(page.getByRole('heading', { name: 'new-book.txt', level: 3 })).toBeVisible()
  await expect(page.getByText('Reading your book', { exact: true })).toBeVisible()
})

test('conversation shows verifiable source passages', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open conversation' }).click()
  await page.getByLabel('Ask a question about this book').fill('What helps roots develop?')
  await page.getByRole('button', { name: 'Send question' }).click()
  const messages = page.getByRole('log', { name: 'Messages' })
  await expect(messages).toContainText('Healthy soil helps roots retain water.')
  await messages.getByText('Chapter 2', { exact: false }).click()
  await expect(messages.getByText(excerpt, { exact: true })).toBeVisible()
  await messages.getByRole('button', { name: 'Open source 1' }).click()
  await expect(page.getByText(passage.text, { exact: true })).toBeVisible()
})

test('resume a book and export a saved note after a reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Resume conversation' }).click()
  await page.getByLabel('Ask a question about this book').fill('How can I help roots develop?')
  await page.getByRole('button', { name: 'Send question' }).click()
  await expect(page.getByRole('button', { name: 'Open source 1' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('log')).toContainText('How can I help roots develop?')
  const passageSwitch = page.getByRole('button', { name: 'Passages & notes' })
  if (await passageSwitch.isVisible()) await passageSwitch.click()
  await page.getByRole('searchbox', { name: 'Search book text' }).fill('Compost')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const match = page.getByRole('button', { name: /Chapter 2.*Compost/ })
  await expect(match.locator('mark')).toHaveText('Compost')
  await match.click()
  await page.getByLabel('Your note').fill('Try adding compost before planting.')
  await page.getByRole('button', { name: 'Save highlight' }).click()
  await expect(page.getByText('Highlight saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'A Small Garden', level: 1 })).toBeVisible()
  if (await passageSwitch.isVisible()) await passageSwitch.click()
  await page.getByRole('button', { name: 'Saved', exact: true }).click()
  await expect(page.getByText('Try adding compost before planting.')).toBeVisible()
  const downloadReady = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export highlights' }).click()
  const download = await downloadReady
  expect(download.suggestedFilename()).toBe('A-Small-Garden-highlights.md')
  expect(await readFile(await download.path(), 'utf8')).toContain('Try adding compost before planting.')
})

test('deleting a book requires an explicit confirmation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Delete A Small Garden' }).click()
  await page.getByRole('button', { name: 'Keep book' }).click()
  await expect(page.getByRole('heading', { name: 'A Small Garden', level: 3 })).toBeVisible()
  await page.getByRole('button', { name: 'Delete A Small Garden' }).click()
  await page.getByRole('button', { name: 'Delete book', exact: true }).click()
  await expect(page.getByText('Your next chapter starts here.')).toBeVisible()
})

test('failed queries can be retried without duplicating the question', async ({ page }) => {
  let failed = true
  await page.route('**/api/v1/query', route => failed ? route.fulfill({ status: 503, json: { detail: 'Please retry shortly.' } }) : route.fulfill({ json: { answer: 'A supported reply', sources: [], source_details: [] } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Open conversation' }).click()
  await page.getByLabel('Ask a question about this book').fill('A question to retry')
  await page.getByRole('button', { name: 'Send question' }).click()
  await expect(page.getByRole('alert', { name: 'Question failed' })).toContainText('Please retry shortly.')
  failed = false
  await page.getByRole('button', { name: 'Retry this question' }).click()
  await expect(page.getByText('A supported reply')).toBeVisible()
  await expect(page.getByText('A question to retry', { exact: true })).toHaveCount(1)
})

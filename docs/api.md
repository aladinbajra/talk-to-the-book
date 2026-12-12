# API reference

Base URL for local development: `http://localhost:8000`. Interactive documentation
is served at `/docs`.

| Method | Path                    | Purpose                            |
|--------|-------------------------|------------------------------------|
| POST   | `/api/v1/upload`        | Upload a book                      |
| POST   | `/api/v1/ingest/start`  | Process an uploaded book           |
| GET    | `/api/v1/ingest/status` | Processing status                  |
| GET    | `/api/v1/books`         | List books                         |
| GET    | `/api/v1/books/{id}`    | Get book metadata and answer mode |
| GET    | `/api/v1/books/{id}/history` | Read saved conversation turns |
| GET    | `/api/v1/books/{id}/passages` | Browse or search book passages |
| GET    | `/api/v1/books/{id}/passages/{chunk_id}` | Read a full passage |
| PUT    | `/api/v1/books/{id}/passages/{chunk_id}/highlight` | Save or update a highlight and note |
| DELETE | `/api/v1/books/{id}/passages/{chunk_id}/highlight` | Remove a highlight |
| POST   | `/api/v1/query`         | Ask a question about a book        |
| POST   | `/api/v1/feedback`      | Rate an answer                     |
| POST   | `/api/v1/delete_book`   | Delete a book and its data         |
| GET    | `/health`               | Health check                       |
| GET    | `/metrics`              | Prometheus metrics                 |

## Upload a book

Multipart form with the file and the user's consent.

```sh
curl -X POST http://localhost:8000/api/v1/upload \
  -F "file=@my_book.pdf" \
  -F "user_consent=true"
```

```json
{
  "book_id": "3f0c...",
  "status": "uploaded",
  "filename": "my_book.pdf",
  "file_size": 1234567,
  "message": "File uploaded successfully. Start ingest with /ingest/start"
}
```

## Process a book

`options` is optional. `chunk_size` accepts 20 to 3000 words and `overlap_percent` 0 to 50.

```sh
curl -X POST http://localhost:8000/api/v1/ingest/start \
  -H "Content-Type: application/json" \
  -d '{"book_id": "3f0c...", "options": {"chunk_size": 600, "overlap_percent": 20}}'
```

Check progress with `GET /api/v1/ingest/status?book_id=3f0c...`. The status is one of
`uploaded`, `parsing`, `chunking`, `embedding`, `ready` or `error`.

## Ask a question

The book must be `ready`. `history` (up to 10 turns) and `options` are optional.
Pass a stable UUID v4 as `request_id` to reuse the saved answer when retrying the same question.
Pick `concise`, `detailed`, or `voice` for generated answers.

```sh
curl -X POST http://localhost:8000/api/v1/query \
  -H "Content-Type: application/json" \
  -d '{
    "book_id": "3f0c...",
    "question": "What is the main theme?",
    "history": [{"user": "Who is the narrator?", "assistant": "..."}],
    "options": {"top_k": 6, "style": "concise"}
  }'
```

```json
{
  "query_id": "4bab6858-12c2-4bd5-a77b-dbbda23a11ff",
  "answer": "The main theme is... [1]",
  "confidence": 0.85,
  "style_score": "interpretive",
  "sources": ["9a1b..."],
  "source_details": [
    {"chunk_id": "9a1b...", "excerpt": "...", "chapter": 1,
     "start_loc": "word_0", "end_loc": "word_600"}
  ],
  "explanation": "Based on the cited book passages.",
  "notes": null
}
```

Inline citation numbers refer to the order in `sources`. When the book does
not support an answer, `answer` is `UNKNOWN IN BOOK` and `sources` is empty.
Without an OpenAI key the service returns passage matches with `style_score`
set to `passages`.

## Resume a conversation

`GET /api/v1/books/{id}/history` returns up to 20 recent turns in chronological
order. Each includes `query_id`, `question`, `created_at`, and the saved `response`.
For earlier turns, pass the response’s `next_cursor` as `before`. Use `limit`
to request 1 to 50 turns.

## Read and save passages

`GET /api/v1/books/{id}/passages` returns `passages` in reading order and a
`next_offset` when more are available. Pass `q` to match a literal word or
phrase, `saved=true` to list highlights, and `limit` from 1 to 30 to change page size.
Passages include the full indexed text, original word offsets, and a highlight
with its note when saved. Send `{"note":"My note"}` to the highlight URL with
`PUT` to save or update it. An empty note saves the passage on its own.

## Rate an answer

```sh
curl -X POST http://localhost:8000/api/v1/feedback \
  -H "Content-Type: application/json" \
  -d '{"query_id": "...", "feedback": "up", "comment": "Helpful"}'
```

Use the `query_id` returned by the query response or conversation history.

## Delete a book

Books that are still processing cannot be deleted.

```sh
curl -X POST http://localhost:8000/api/v1/delete_book \
  -H "Content-Type: application/json" \
  -d '{"book_id": "3f0c..."}'
```

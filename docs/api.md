# API reference

Base URL for local development: `http://localhost:8000`. Interactive documentation
is served at `/docs`.

| Method | Path                    | Purpose                            |
|--------|-------------------------|------------------------------------|
| POST   | `/api/v1/upload`        | Upload a book                      |
| POST   | `/api/v1/ingest/start`  | Process an uploaded book           |
| GET    | `/api/v1/ingest/status` | Processing status                  |
| GET    | `/api/v1/books`         | List books                         |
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
  "answer": "The main theme is...",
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

When the book does not support an answer, `answer` is `UNKNOWN IN BOOK` and `sources`
is empty.

## Rate an answer

```sh
curl -X POST http://localhost:8000/api/v1/feedback \
  -H "Content-Type: application/json" \
  -d '{"query_id": "...", "feedback": "up", "comment": "Helpful"}'
```

Known gap: the query response does not yet return `query_id`, so API clients cannot
use this endpoint.

## Delete a book

Books that are still processing cannot be deleted.

```sh
curl -X POST http://localhost:8000/api/v1/delete_book \
  -H "Content-Type: application/json" \
  -d '{"book_id": "3f0c..."}'
```

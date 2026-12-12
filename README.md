# Talk to the Book

Turn your books into a searchable reading workspace. Ask questions, read the cited passages, and keep the highlights and notes you want to revisit.

## Features

- Upload PDF, TXT and ePub files
- Resume each book’s conversation after you close the app
- Open citations in the passage reader and search the full text for a word or phrase
- Save passages with your own notes and export them as Markdown
- Find relevant passages with local models, or connect OpenAI for generated answers with citations
- Permanently delete a book, its index, conversations, and highlights

## Tech stack

| Layer     | Technology                                      |
|-----------|-------------------------------------------------|
| Frontend  | Next.js 16, React 19, Tailwind CSS              |
| Backend   | Python, FastAPI, SQLAlchemy                     |
| Retrieval | Sentence Transformers, FAISS                    |
| Answers   | OpenAI API (`gpt-4o-mini` by default)           |
| Storage   | SQLite or PostgreSQL; local disk or Amazon S3   |

## Project structure

```
backend/
  app/
    api/        HTTP endpoints
    core/       configuration, logging, metrics
    db/         database models and sessions
    prompts/    language model prompts
    services/   ingestion, chunking, embeddings, retrieval, storage
  tests/
frontend/
  components/   Library, Conversation, UploadBook
  pages/
  services/     API client
  styles/
  tests/e2e/
docs/           API reference and deployment guide
```

## Getting started

Requirements are Python 3.11+ and Node.js 20.9+. An OpenAI API key is optional.

### Backend

```sh
python -m venv .venv
# Activate .venv with the command for your shell.
python -m pip install -r backend/requirements.txt
cd backend
# To enable generated answers, copy .env.example to .env and set OPENAI_API_KEY.
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Frontend

In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open <http://localhost:3000> and add a book. The first use downloads the local
embedding model and, when needed, a reranker. Without an OpenAI key, questions
return relevant passages for you to inspect. With a key, book profiling and
answer generation send selected book text to OpenAI.

### Docker

```sh
# Optionally set OPENAI_API_KEY in your shell or in a .env file next to docker-compose.yml.
docker compose up --build
```

## Configuration

See [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example).
The frontend forwards `/api/v1` requests to the backend; set `BACKEND_URL` before
building if the backend runs elsewhere.

## Testing

The tests need no API credits and no model downloads.

```sh
python -m pip install -r backend/requirements-test.txt
cd backend
python -m pytest tests -q
python -m black --check app
python -m isort --check-only app
```

```sh
cd frontend
npm ci
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

## Documentation

- [API reference](docs/api.md)
- [Deployment guide](docs/deployment.md)

## Limitations

- Built for a single trusted user: the API has no authentication.
- Book processing runs inside the API process, so a restart interrupts it.
- Citation checks validate the passage IDs. Read the cited passages to evaluate
  a generated answer’s interpretation.

# Deployment guide

## Docker Compose

```sh
# Optionally set OPENAI_API_KEY in your shell or in a .env file next to docker-compose.yml.
docker compose up --build -d
```

| Service  | Address                      |
|----------|------------------------------|
| Web app  | http://localhost:3000        |
| API      | http://localhost:8000        |
| API docs | http://localhost:8000/docs   |

Books, indices and the SQLite database are kept in `./storage`, logs in `./logs`.

## Environment variables

Compose passes only the variables listed under `environment` in `docker-compose.yml`;
add any other setting there.

| Variable              | Default                             | Purpose                        |
|-----------------------|-------------------------------------|--------------------------------|
| `OPENAI_API_KEY`      | empty                               | Enables generated answers and book profiling |
| `DEFAULT_LLM_MODEL`   | `gpt-4o-mini`                       | Model used for answers         |
| `DATABASE_URL`        | `sqlite:///./talk_to_the_book.db`   | SQLite or PostgreSQL           |
| `STORAGE_TYPE`        | `local`                             | `local` or `s3`                |
| `STORAGE_PATH`        | `./storage`                         | Uploaded files                 |
| `FAISS_INDEX_PATH`    | `./storage/indices`                 | Vector indices                 |
| `ENCRYPTION_KEY`      | `change-me-in-production`           | Set to encrypt uploads         |
| `RERANK_ENABLED`      | `true`                              | Cross-encoder reranking        |

For S3 also set `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY`. Only uploaded files move to S3; vector indices stay on disk.

## Encryption

Uploads are encrypted once `ENCRYPTION_KEY` differs from its default. Keep a copy of
the key: files encrypted with it cannot be read without it.

## Before exposing the app

The API has no authentication. Put it behind a reverse proxy that provides TLS and
access control, keep `/metrics` private and restrict `CORS_ORIGINS`.

## Backups

Back up the storage directory, the database and the encryption key together.
The database includes conversations and highlights. Existing installations
create the highlights table on startup.

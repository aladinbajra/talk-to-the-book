"""
Application configuration.

Every setting can be overridden by an environment variable of the same name,
or by a `.env` file in the working directory.
"""

from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings."""

    model_config = SettingsConfigDict(
        env_file=".env", case_sensitive=True, extra="ignore"
    )

    # API
    DEBUG: bool = False
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
    ]

    # Database
    DATABASE_URL: str = "sqlite:///./talk_to_the_book.db"

    # Storage
    STORAGE_TYPE: str = "local"  # local or s3
    STORAGE_PATH: str = "./storage"
    FAISS_INDEX_PATH: str = "./storage/indices"
    S3_BUCKET: str = ""
    S3_REGION: str = "us-east-1"
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""

    # Uploads and security
    MAX_UPLOAD_BYTES: int = 100 * 1024 * 1024
    REQUIRE_USER_CONSENT: bool = True
    ENCRYPTION_KEY: str = "change-me-in-production"

    # Language model
    OPENAI_API_KEY: str = ""
    DEFAULT_LLM_PROVIDER: str = "openai"
    DEFAULT_LLM_MODEL: str = "gpt-4o-mini"
    LLM_TIMEOUT_SECONDS: float = 60.0

    # Embeddings and retrieval
    EMBEDDING_MODEL: str = "sentence-transformers/all-mpnet-base-v2"
    EMBEDDING_BATCH_SIZE: int = 32
    TOP_K_RETRIEVAL: int = 6
    SIMILARITY_THRESHOLD: float = 0.12
    RERANK_ENABLED: bool = True
    RERANK_MODEL: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"

    # Chunking
    DEFAULT_CHUNK_SIZE: int = 600
    DEFAULT_OVERLAP_PERCENT: int = 20


settings = Settings()

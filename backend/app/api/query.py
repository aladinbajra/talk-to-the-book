"""
Query endpoint for asking questions about books.
"""

import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Annotated, Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi import Query as Param
from pydantic import UUID4, BaseModel, ConfigDict, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.books import require_book
from app.core.metrics import (
    average_confidence_gauge,
    query_count_total,
    query_latency_seconds,
    retrieval_latency_seconds,
    unknown_rate_counter,
)
from app.db.database import get_db
from app.db.models import Book, Query
from app.services.query import QueryService

router = APIRouter()


class QueryOptions(BaseModel):
    top_k: int = Field(default=6, ge=1, le=20)
    style: Literal["concise", "detailed", "voice"] = "concise"


class ConversationTurn(BaseModel):
    user: str = Field(default="", max_length=4000)
    assistant: str = Field(default="", max_length=12000)


class QueryRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    book_id: str
    user_id: Optional[str] = None
    request_id: Optional[UUID4] = None
    question: str = Field(min_length=1, max_length=4000)
    history: Optional[List[ConversationTurn]] = Field(default=None, max_length=10)
    options: Optional[QueryOptions] = None


class QueryResponse(BaseModel):
    query_id: str
    answer: str
    confidence: float
    style_score: str
    sources: List[str]
    source_details: List[Dict[str, Any]] = Field(default_factory=list)
    explanation: str
    notes: Optional[str] = None


@router.get("/books/{book_id}/history")
def book_history(
    book_id: str,
    before: Annotated[str | None, Param(max_length=64)] = None,
    limit: Annotated[int, Param(ge=1, le=50)] = 20,
    db: Session = Depends(get_db),
):
    require_book(db, book_id)
    history = db.query(Query).filter(Query.book_id == book_id)
    if before:
        anchor = db.get(Query, before)
        if anchor is None or anchor.book_id != book_id:
            raise HTTPException(status_code=404, detail="History page not found")
        timestamp = (
            select(Query.created_at).where(Query.query_id == before).scalar_subquery()
        )
        history = history.filter(
            or_(
                Query.created_at < timestamp,
                and_(Query.created_at == timestamp, Query.query_id < before),
            )
        )
    rows = (
        history.order_by(Query.created_at.desc(), Query.query_id.desc())
        .limit(limit + 1)
        .all()
    )
    return {
        "turns": [
            {
                "query_id": row.query_id,
                "question": row.question,
                "created_at": row.created_at,
                "response": row.response,
            }
            for row in reversed(rows[:limit])
        ],
        "next_cursor": rows[limit - 1].query_id if len(rows) > limit else None,
    }


def recorded_answer(record, request):
    if (
        record.book_id != request.book_id
        or record.question != request.question
        or record.user_id != request.user_id
    ):
        raise HTTPException(
            status_code=409, detail="This question ID is already in use."
        )
    return dict(record.response, query_id=record.query_id)


@router.post("/query", response_model=QueryResponse)
async def query_book(request: QueryRequest, db: Session = Depends(get_db)):
    """
    Query a book and get an answer.
    """
    start_time = time.time()

    # Get book
    book = db.query(Book).filter(Book.book_id == request.book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    if book.ingest_status != "ready":
        raise HTTPException(
            status_code=400,
            detail=f"Book not ready. Current status: {book.ingest_status}",
        )

    query_id = str(request.request_id or uuid.uuid4())
    prior = db.get(Query, query_id) if request.request_id else None
    if prior is not None:
        return recorded_answer(prior, request)

    query_service = QueryService()

    try:
        # Retrieve and generate
        retrieval_start = time.time()
        response = await query_service.process_query(
            book_id=request.book_id,
            question=request.question,
            history=[turn.model_dump() for turn in request.history or []],
            options=(
                request.options.model_dump(exclude_unset=True)
                if request.options
                else {}
            ),
        )
        retrieval_time = time.time() - retrieval_start

        # Record metrics
        total_time = time.time() - start_time
        query_latency_seconds.labels(book_id=request.book_id).observe(total_time)
        retrieval_latency_seconds.labels(book_id=request.book_id).observe(
            retrieval_time
        )
        query_count_total.labels(book_id=request.book_id, status="success").inc()

        if response.get("notes") == "UNKNOWN IN BOOK":
            unknown_rate_counter.labels(book_id=request.book_id).inc()

        if response.get("confidence"):
            average_confidence_gauge.labels(book_id=request.book_id).set(
                response["confidence"]
            )

        query_record = Query(
            query_id=query_id,
            book_id=request.book_id,
            user_id=request.user_id,
            question=request.question,
            response=response,
            confidence=response.get("confidence", 0.0),
            answer_type=response.get("style_score", "factual"),
            source_chunk_ids=response.get("sources", []),
            created_at=datetime.now(timezone.utc),
        )
        db.add(query_record)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            prior = db.get(Query, query_id)
            if prior is None:
                raise
            return recorded_answer(prior, request)

        return dict(response, query_id=query_id)
    except HTTPException:
        raise
    except Exception as e:
        query_count_total.labels(book_id=request.book_id, status="error").inc()
        db.rollback()
        logging.getLogger(__name__).exception("Book query failed")
        raise HTTPException(
            status_code=503,
            detail="The answer service is unavailable. Please retry shortly.",
        ) from e

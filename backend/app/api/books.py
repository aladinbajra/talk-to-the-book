"""
Library and passage endpoints.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi import Query as Param
from pydantic import BaseModel, Field
from sqlalchemy import Integer, cast, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.database import get_db
from app.db.models import Book, Chunk, Highlight, Query

router = APIRouter()


def book_summary(book, question_count, last_used):
    return {
        "book_id": book.book_id,
        "title": book.title,
        "author": book.author,
        "language": book.language,
        "file_format": book.file_format,
        "ingest_status": book.ingest_status,
        "total_words": book.total_words,
        "total_pages_estimate": book.total_pages_estimate,
        "copyright_flag": book.copyright_flag,
        "created_at": book.created_at.isoformat() if book.created_at else None,
        "updated_at": book.updated_at.isoformat() if book.updated_at else None,
        "question_count": question_count or 0,
        "last_used": last_used.isoformat() if last_used else None,
        "answer_mode": "generated" if settings.OPENAI_API_KEY.strip() else "passages",
    }


def require_book(db, book_id, *, ready=False):
    book = db.get(Book, book_id)
    if book is None:
        raise HTTPException(status_code=404, detail="Book not found")
    if ready and book.ingest_status != "ready":
        raise HTTPException(
            status_code=409, detail="This book is still being prepared."
        )
    return book


def require_passage(db, book_id, chunk_id):
    chunk = db.get(Chunk, chunk_id)
    if chunk is None or chunk.book_id != book_id:
        raise HTTPException(status_code=404, detail="Passage not found in this book.")
    return chunk


def passage_summary(chunk, highlight):
    return {
        "chunk_id": chunk.chunk_id,
        "text": chunk.chunk_text,
        "chapter": chunk.chapter_number,
        "start_loc": chunk.start_loc,
        "end_loc": chunk.end_loc,
        "highlight": {"note": highlight.note} if highlight is not None else None,
    }


@router.get("/books")
def list_books(db: Session = Depends(get_db)):
    activity = (
        db.query(
            Query.book_id,
            func.count(Query.query_id).label("question_count"),
            func.max(Query.created_at).label("last_used"),
        )
        .group_by(Query.book_id)
        .subquery()
    )
    books = (
        db.query(Book, activity.c.question_count, activity.c.last_used)
        .outerjoin(activity, Book.book_id == activity.c.book_id)
        .order_by(Book.created_at.desc(), Book.book_id)
    )
    return {"books": [book_summary(*row) for row in books]}


@router.get("/books/{book_id}")
def get_book(book_id: str, db: Session = Depends(get_db)):
    book = require_book(db, book_id)
    count, last_used = (
        db.query(func.count(Query.query_id), func.max(Query.created_at))
        .filter(Query.book_id == book_id)
        .one()
    )
    return book_summary(book, count, last_used)


@router.get("/books/{book_id}/passages")
def list_passages(
    book_id: str,
    q: Annotated[str, Param(max_length=200)] = "",
    saved: bool = False,
    offset: Annotated[int, Param(ge=0)] = 0,
    limit: Annotated[int, Param(ge=1, le=30)] = 8,
    db: Session = Depends(get_db),
):
    require_book(db, book_id, ready=True)
    passages = (
        db.query(Chunk, Highlight)
        .outerjoin(Highlight, Highlight.chunk_id == Chunk.chunk_id)
        .filter(Chunk.book_id == book_id)
    )
    if q.strip():
        passages = passages.filter(
            Chunk.chunk_text.icontains(q.strip(), autoescape=True)
        )
    if saved:
        passages = passages.filter(Highlight.chunk_id.is_not(None))

    # Locations use word offsets. Sorting the strings would put word_100 before word_20.
    word_offset = cast(func.substr(Chunk.start_loc, 6), Integer)
    rows = (
        passages.order_by(word_offset, Chunk.chunk_id)
        .offset(offset)
        .limit(limit + 1)
        .all()
    )
    return {
        "passages": [passage_summary(*row) for row in rows[:limit]],
        "next_offset": offset + limit if len(rows) > limit else None,
    }


@router.get("/books/{book_id}/passages/{chunk_id}")
def get_passage(book_id: str, chunk_id: str, db: Session = Depends(get_db)):
    require_book(db, book_id, ready=True)
    chunk = require_passage(db, book_id, chunk_id)
    return passage_summary(chunk, chunk.highlight)


class HighlightInput(BaseModel):
    note: str = Field(default="", max_length=4000)


@router.put("/books/{book_id}/passages/{chunk_id}/highlight")
def save_highlight(
    book_id: str, chunk_id: str, body: HighlightInput, db: Session = Depends(get_db)
):
    require_book(db, book_id, ready=True)
    require_passage(db, book_id, chunk_id)
    note = body.note.strip()
    highlight = db.get(Highlight, chunk_id)
    if highlight is None:
        db.add(Highlight(chunk_id=chunk_id, note=note))
    else:
        highlight.note = note
    try:
        db.commit()
    except IntegrityError:
        # A simultaneous first save may have already inserted this highlight.
        db.rollback()
        highlight = db.get(Highlight, chunk_id)
        if highlight is None:
            raise HTTPException(
                status_code=409, detail="The passage could not be saved."
            )
        highlight.note = note
        db.commit()
    return {"note": note}


@router.delete("/books/{book_id}/passages/{chunk_id}/highlight", status_code=204)
def remove_highlight(book_id: str, chunk_id: str, db: Session = Depends(get_db)):
    require_book(db, book_id, ready=True)
    require_passage(db, book_id, chunk_id)
    db.query(Highlight).filter(Highlight.chunk_id == chunk_id).delete()
    db.commit()

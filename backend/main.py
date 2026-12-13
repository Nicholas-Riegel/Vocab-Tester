from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional, List
from db import get_connection, ensure_realms_table, ensure_realm_ids_column, migrate_realm_names_to_ids
from pydantic import BaseModel

app = FastAPI()

# Ensure database schema is up to date
ensure_realms_table()
ensure_realm_ids_column()
migrate_realm_names_to_ids()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",    # Vite's default port
        "http://127.0.0.1:5173",    # Vite on 127.0.0.1
        "chrome-extension://*",     # Allow Chrome extension
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/realms")
def get_realms():
    """Get list of all available realms with their IDs."""
    conn = get_connection()
    try:
        rows = conn.execute("SELECT id, name FROM realms ORDER BY id").fetchall()
        return [{"id": row[0], "name": row[1]} for row in rows]
    finally:
        conn.close()

@app.get("/sources")
def get_sources():
    """Get distinct sources with the chapters that exist for each."""
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT source, chapter FROM vocab WHERE source IS NOT NULL AND chapter > 0 "
            "GROUP BY source, chapter ORDER BY source, chapter"
        ).fetchall()
        result = {}
        for source, chapter in rows:
            result.setdefault(source, []).append(chapter)
        return [{"source": s, "chapters": c} for s, c in result.items()]
    finally:
        conn.close()

@app.get("/vocab")
def get_vocab(
    source: Optional[str] = Query(None),
    chapter: Optional[int] = Query(None),
    word_type: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    realm: Optional[str] = Query(None),
):
    conn = get_connection()
    try:
        sql = "SELECT * FROM vocab WHERE 1=1"
        params = []

        # For nouns, use noun_flagged column; for other types, use flagged column
        is_noun = word_type == 'noun'
        flag_column = 'noun_flagged' if is_noun else 'flagged'
        
        if status == 'flagged':
            sql += f" AND {flag_column} >= 1"
        elif status == 'superflagged':
            sql += f" AND {flag_column} = 2"
        elif status == 'essential':
            sql += f" AND {flag_column} = 3"
        # 'all' or any other status: no filter

        if source == 'Frequency List':
            sql += " AND frequency_rank IS NOT NULL"
        elif source:
            sql += " AND source = ?"
            params.append(source)
        if chapter is not None:
            sql += " AND chapter = ?"
            params.append(chapter)
        if word_type:
            sql += " AND word_type = ?"
            params.append(word_type)
        if level:
            sql += " AND level = ?"
            params.append(level)
        if realm:
            # Get realm ID from realm name
            realm_row = conn.execute("SELECT id FROM realms WHERE name = ?", (realm,)).fetchone()
            if realm_row:
                realm_id = str(realm_row[0])
                # Search for realm ID in comma-separated realm_ids (with word boundaries)
                sql += " AND (realm_ids = ? OR realm_ids LIKE ? OR realm_ids LIKE ? OR realm_ids LIKE ?)"
                params.extend([realm_id, f"{realm_id},%", f"%,{realm_id}", f"%,{realm_id},%"])

        if source == 'Frequency List':
            sql += " ORDER BY frequency_rank"
        else:
            sql += " ORDER BY id"
        rows = conn.execute(sql, params).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()
        
class FlagUpdate(BaseModel):
    flagged: int

@app.patch("/vocab/{word_id}/flag")
def update_flag(word_id: int, body: FlagUpdate):
    conn = get_connection()
    try:
        conn.execute(
            "UPDATE vocab SET flagged = ? WHERE id = ?",
            (body.flagged, word_id)
        )
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()

class NounFlagUpdate(BaseModel):
    noun_flagged: int

@app.patch("/vocab/{word_id}/noun_flag")
def update_noun_flag(word_id: int, body: NounFlagUpdate):
    conn = get_connection()
    try:
        conn.execute(
            "UPDATE vocab SET noun_flagged = ? WHERE id = ?",
            (body.noun_flagged, word_id)
        )
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()

class VocabUpdate(BaseModel):
    word: str
    article: Optional[str] = None
    english: str
    word_type: str
    source: str
    chapter: int
    forms: Optional[str] = None
    plural: Optional[str] = None
    notes: Optional[str] = None
    example: Optional[str] = None
    realm_ids: Optional[str] = None  # Comma-separated realm IDs, e.g. '1,3,5'

@app.delete("/vocab/{word_id}")
def delete_vocab(word_id: int):
    conn = get_connection()
    try:
        conn.execute("DELETE FROM vocab WHERE id = ?", (word_id,))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()

@app.put("/vocab/{word_id}")
def update_vocab(word_id: int, body: VocabUpdate):
    conn = get_connection()
    try:
        conn.execute(
            """UPDATE vocab SET
                word = ?, article = ?, english = ?, word_type = ?,
                source = ?, chapter = ?, forms = ?, plural = ?,
                notes = ?, example = ?, realm_ids = ?
            WHERE id = ?""",
            (body.word, body.article, body.english, body.word_type,
             body.source, body.chapter, body.forms, body.plural,
             body.notes, body.example, body.realm_ids or '', word_id)
        )
        conn.commit()
        row = conn.execute("SELECT * FROM vocab WHERE id = ?", (word_id,)).fetchone()
        return dict(row)
    finally:
        conn.close()

@app.get("/api/translate")
def translate_word(word: str = Query(...)):
    """Look up a German word in the database. Returns translation if found."""
    conn = get_connection()
    try:
        # Search for exact match (case-insensitive)
        row = conn.execute(
            "SELECT id, word, article, english, word_type, forms, plural FROM vocab WHERE LOWER(word) = LOWER(?)",
            (word,)
        ).fetchone()
        
        if row:
            return {
                "found": True,
                "word": row[1],
                "article": row[2],
                "english": row[3],
                "word_type": row[4],
                "forms": row[5],
                "plural": row[6],
                "id": row[0]
            }
        else:
            return {"found": False}
    finally:
        conn.close()

class QuickAddVocab(BaseModel):
    word: str
    english: str
    article: Optional[str] = None
    word_type: str = "other"

@app.post("/api/vocab/quick-add")
def quick_add_vocab(body: QuickAddVocab):
    """Quickly add a new vocabulary word from the browser extension."""
    conn = get_connection()
    try:
        conn.execute(
            """INSERT INTO vocab (word, article, english, word_type, source, chapter, flagged, realm)
               VALUES (?, ?, ?, ?, 'Browser Extension', 0, 0, '[]')""",
            (body.word, body.article, body.english, body.word_type)
        )
        conn.commit()
        row_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
        row = conn.execute("SELECT * FROM vocab WHERE id = ?", (row_id,)).fetchone()
        return {"ok": True, "word": dict(row)}
    finally:
        conn.close()
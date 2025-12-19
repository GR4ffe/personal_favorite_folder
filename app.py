import os
import json
import csv
import io
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Dict, Any

from flask import Flask, request, jsonify, send_from_directory, send_file, abort
from werkzeug.exceptions import HTTPException
from sqlalchemy import (
    create_engine,
    Column,
    Integer,
    String,
    Text,
    DateTime,
    Boolean,
    Table,
    ForeignKey,
    or_,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker, scoped_session

# Paths and configuration
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.getenv("PERSONAL_KB_DATA_DIR", Path.home() / ".personal_kb"))
DB_PATH = DATA_DIR / "data.db"

# Ensure data directory exists
DATA_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(
    DATABASE_URL, connect_args={"check_same_thread": False}, future=True, echo=False
)
SessionLocal = scoped_session(sessionmaker(bind=engine, autoflush=False, autocommit=False))
Base = declarative_base()

# Association table
item_tags = Table(
    "item_tags",
    Base.metadata,
    Column("item_id", Integer, ForeignKey("items.id"), primary_key=True),
    Column("tag_id", Integer, ForeignKey("tags.id"), primary_key=True),
)


class Item(Base):
    __tablename__ = "items"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    url = Column(String(2048), nullable=True)
    content = Column(Text, nullable=True)
    type = Column(String(20), nullable=False, default="note")  # website | note
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    is_favorite = Column(Boolean, default=False, nullable=False)

    tags = relationship("Tag", secondary=item_tags, back_populates="items")

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "url": self.url,
            "content": self.content,
            "type": self.type,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
            "is_favorite": self.is_favorite,
            "tags": [tag.to_dict() for tag in self.tags],
        }


class Tag(Base):
    __tablename__ = "tags"

    id = Column(Integer, primary_key=True)
    name = Column(String(100), unique=True, nullable=False)
    color = Column(String(20), nullable=True)

    items = relationship("Item", secondary=item_tags, back_populates="tags")

    def to_dict(self) -> Dict[str, Any]:
        return {"id": self.id, "name": self.name, "color": self.color}


# Flask app
app = Flask(
    __name__,
    static_folder=str(BASE_DIR / "static"),
    static_url_path="/static",
)


def init_db() -> None:
    """Create tables if they do not exist."""
    Base.metadata.create_all(engine)


init_db()


@app.errorhandler(HTTPException)
def handle_http_error(err: HTTPException):
    response = jsonify({
        "code": err.code,
        "name": err.name,
        "description": err.description,
    })
    response.status_code = err.code
    return response


# Utilities

def parse_bool(value: Optional[str]) -> Optional[bool]:
    if value is None:
        return None
    value = value.lower().strip()
    if value in {"true", "1", "yes", "y", "on"}:
        return True
    if value in {"false", "0", "no", "n", "off"}:
        return False
    return None


def get_or_create_tag(session, tag_data: Any) -> Optional[Tag]:
    """Accepts dict or string to find or create a Tag."""
    if tag_data is None:
        return None
    if isinstance(tag_data, dict):
        tag_id = tag_data.get("id")
        name = tag_data.get("name")
        color = tag_data.get("color")
        if tag_id:
            tag = session.get(Tag, tag_id)
            return tag
        if name:
            existing = session.query(Tag).filter(Tag.name == name).one_or_none()
            if existing:
                # Optionally update color if provided
                if color and existing.color != color:
                    existing.color = color
                return existing
            tag = Tag(name=name.strip(), color=color)
            session.add(tag)
            return tag
    elif isinstance(tag_data, str):
        name = tag_data.strip()
        existing = session.query(Tag).filter(Tag.name == name).one_or_none()
        if existing:
            return existing
        tag = Tag(name=name, color=None)
        session.add(tag)
        return tag
    return None


# Routes


@app.route("/")
def serve_index():
    return send_from_directory(app.static_folder, "index.html")


@app.route("/api/health")
def health():
    return jsonify({"status": "ok", "time": datetime.utcnow().isoformat()})


@app.route("/api/items", methods=["GET"])
def list_items():
    session = SessionLocal()
    try:
        query = session.query(Item)

        search = request.args.get("q")
        item_type = request.args.get("type")
        favorite_param = parse_bool(request.args.get("favorite"))
        tag_names = request.args.getlist("tag")  # names
        tag_ids = request.args.getlist("tag_id")

        if search:
            pattern = f"%{search}%"
            query = query.join(Item.tags, isouter=True).filter(
                or_(Item.title.ilike(pattern), Item.content.ilike(pattern), Tag.name.ilike(pattern))
            )

        if item_type in {"website", "note"}:
            query = query.filter(Item.type == item_type)

        if favorite_param is not None:
            query = query.filter(Item.is_favorite == favorite_param)

        if tag_names:
            query = query.filter(Item.tags.any(Tag.name.in_(tag_names)))

        if tag_ids:
            try:
                tag_ids_int = [int(tid) for tid in tag_ids]
                query = query.filter(Item.tags.any(Tag.id.in_(tag_ids_int)))
            except ValueError:
                abort(400, description="Invalid tag_id parameter")

        items = query.order_by(Item.updated_at.desc()).all()
        return jsonify([item.to_dict() for item in items])
    finally:
        session.close()


@app.route("/api/items", methods=["POST"])
def create_item():
    payload = request.get_json(force=True, silent=True) or {}
    title = (payload.get("title") or "").strip()
    item_type = payload.get("type") or "note"
    url = payload.get("url")
    content = payload.get("content")
    is_favorite = bool(payload.get("is_favorite", False))
    tags_payload = payload.get("tags", [])

    if not title:
        abort(400, description="Title is required")
    if item_type not in {"website", "note"}:
        abort(400, description="Invalid type")
    if item_type == "website" and not url:
        abort(400, description="URL is required for website type")

    session = SessionLocal()
    try:
        now = datetime.utcnow()
        item = Item(
            title=title,
            url=url,
            content=content,
            type=item_type,
            created_at=now,
            updated_at=now,
            is_favorite=is_favorite,
        )

        tags: List[Tag] = []
        for t in tags_payload:
            tag = get_or_create_tag(session, t)
            if tag:
                tags.append(tag)
        item.tags = tags

        session.add(item)
        session.commit()
        session.refresh(item)
        return jsonify(item.to_dict()), 201
    finally:
        session.close()


@app.route("/api/items/<int:item_id>", methods=["GET"])
def get_item(item_id: int):
    session = SessionLocal()
    try:
        item = session.get(Item, item_id)
        if not item:
            abort(404, description="Item not found")
        return jsonify(item.to_dict())
    finally:
        session.close()


@app.route("/api/items/<int:item_id>", methods=["PUT"])
def update_item(item_id: int):
    payload = request.get_json(force=True, silent=True) or {}

    session = SessionLocal()
    try:
        item = session.get(Item, item_id)
        if not item:
            abort(404, description="Item not found")

        title = payload.get("title")
        item_type = payload.get("type")
        url = payload.get("url") if "url" in payload else item.url
        content = payload.get("content") if "content" in payload else item.content
        is_favorite = payload.get("is_favorite")
        tags_payload = payload.get("tags")

        if title is not None:
            if not str(title).strip():
                abort(400, description="Title cannot be empty")
            item.title = title.strip()

        if item_type is not None:
            if item_type not in {"website", "note"}:
                abort(400, description="Invalid type")
            item.type = item_type

        if url is not None:
            item.url = url
        if content is not None:
            item.content = content
        if is_favorite is not None:
            item.is_favorite = bool(is_favorite)

        if tags_payload is not None:
            tags: List[Tag] = []
            for t in tags_payload:
                tag = get_or_create_tag(session, t)
                if tag:
                    tags.append(tag)
            item.tags = tags

        item.updated_at = datetime.utcnow()
        session.commit()
        session.refresh(item)
        return jsonify(item.to_dict())
    finally:
        session.close()


@app.route("/api/items/<int:item_id>", methods=["DELETE"])
def delete_item(item_id: int):
    session = SessionLocal()
    try:
        item = session.get(Item, item_id)
        if not item:
            abort(404, description="Item not found")
        session.delete(item)
        session.commit()
        return jsonify({"status": "deleted", "id": item_id})
    finally:
        session.close()


@app.route("/api/tags", methods=["GET"])
def list_tags():
    session = SessionLocal()
    try:
        tags = session.query(Tag).order_by(Tag.name.asc()).all()
        return jsonify([t.to_dict() for t in tags])
    finally:
        session.close()


@app.route("/api/tags", methods=["POST"])
def create_tag():
    payload = request.get_json(force=True, silent=True) or {}
    name = (payload.get("name") or "").strip()
    color = payload.get("color")
    if not name:
        abort(400, description="Tag name is required")
    session = SessionLocal()
    try:
        existing = session.query(Tag).filter(Tag.name == name).one_or_none()
        if existing:
            return jsonify(existing.to_dict()), 200
        tag = Tag(name=name, color=color)
        session.add(tag)
        session.commit()
        session.refresh(tag)
        return jsonify(tag.to_dict()), 201
    finally:
        session.close()


@app.route("/api/export", methods=["GET"])
def export_data():
    fmt = request.args.get("format", "json").lower()
    session = SessionLocal()
    try:
        items = session.query(Item).order_by(Item.created_at.asc()).all()
        serialized = [item.to_dict() for item in items]

        if fmt == "json":
            buf = io.BytesIO(json.dumps(serialized, ensure_ascii=False, indent=2).encode("utf-8"))
            return send_file(
                buf,
                mimetype="application/json",
                as_attachment=True,
                download_name="export.json",
            )
        elif fmt == "csv":
            csv_buf = io.StringIO()
            writer = csv.writer(csv_buf)
            writer.writerow(
                [
                    "id",
                    "title",
                    "url",
                    "content",
                    "type",
                    "created_at",
                    "updated_at",
                    "is_favorite",
                    "tags",
                ]
            )
            for item in serialized:
                tag_names = ",".join([t.get("name", "") for t in item.get("tags", [])])
                writer.writerow(
                    [
                        item.get("id"),
                        item.get("title"),
                        item.get("url"),
                        item.get("content"),
                        item.get("type"),
                        item.get("created_at"),
                        item.get("updated_at"),
                        item.get("is_favorite"),
                        tag_names,
                    ]
                )
            csv_buf.seek(0)
            return send_file(
                io.BytesIO(csv_buf.getvalue().encode("utf-8")),
                mimetype="text/csv",
                as_attachment=True,
                download_name="export.csv",
            )
        else:
            abort(400, description="Unsupported format; use json or csv")
    finally:
        session.close()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)

from collections.abc import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()

connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, echo=False)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Declarative base for all SQLAlchemy ORM models."""


def get_db() -> Generator[Session, None, None]:
    """Provide a transactional SQLAlchemy session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create database tables and apply lightweight SQLite column migrations."""
    from app.models import stock  # noqa: F401 - registers ORM models with Base

    Base.metadata.create_all(bind=engine)

    if settings.DATABASE_URL.startswith("sqlite"):
        with engine.begin() as conn:
            cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(news_articles)")).fetchall()
            }
            if cols:
                if "author" not in cols:
                    conn.execute(text("ALTER TABLE news_articles ADD COLUMN author VARCHAR(160)"))
                if "published_dt" not in cols:
                    conn.execute(text("ALTER TABLE news_articles ADD COLUMN published_dt DATETIME"))
                if "category" not in cols:
                    conn.execute(
                        text(
                            "ALTER TABLE news_articles ADD COLUMN category VARCHAR(48) NOT NULL DEFAULT 'Market trends'"
                        )
                    )
            msg_cols = {
                row[1]
                for row in conn.execute(text("PRAGMA table_info(chat_messages)")).fetchall()
            }
            if msg_cols and "conversation_id" not in msg_cols:
                # Replace legacy v1 chat_messages schema cleanly
                conn.execute(text("DROP TABLE chat_messages"))
                Base.metadata.create_all(bind=conn)
            elif msg_cols and "sources_json" not in msg_cols:
                conn.execute(
                    text("ALTER TABLE chat_messages ADD COLUMN sources_json TEXT NOT NULL DEFAULT '[]'")
                )


def check_db_health() -> bool:
    """Verify database connectivity with a lightweight SELECT 1 query."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False

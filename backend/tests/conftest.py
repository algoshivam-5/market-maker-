from collections.abc import Generator
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import Base, get_db
from app.core.rate_limiter import rate_limiter
from app.main import app
from app.services.market_data_service import market_data_service
from app.services.news_service import news_service


@pytest.fixture(autouse=True)
def _clear_service_caches():
    """Ensure service TTL caches and rate limiter buckets are isolated per test."""
    market_data_service.clear_cache()
    news_service.clear_cache()
    rate_limiter.clear()
    yield
    market_data_service.clear_cache()
    news_service.clear_cache()
    rate_limiter.clear()


@pytest.fixture()
def db_session(tmp_path) -> Generator[Session, None, None]:
    """Provide an isolated SQLite test database session per test."""
    db_file = tmp_path / "test_marketmind.db"
    test_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    from app.models import stock  # noqa: F401

    Base.metadata.create_all(bind=test_engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        test_engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """FastAPI TestClient wired to the isolated test SQLite database."""

    def override_get_db() -> Generator[Session, None, None]:
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import ResourceNotFoundError, ValidationDomainError
from app.models.stock import SavedStock, Watchlist
from app.schemas.common import ErrorResponse
from app.schemas.watchlist import (
    SavedStockCreate,
    SavedStockOut,
    WatchlistCreate,
    WatchlistOut,
)

router = APIRouter(prefix="/watchlists", tags=["Watchlists"])


@router.get("", response_model=list[WatchlistOut], summary="List Watchlists")
def list_watchlists(db: Session = Depends(get_db)) -> list[WatchlistOut]:
    rows = db.query(Watchlist).order_by(Watchlist.created_at.asc()).all()
    return [WatchlistOut.model_validate(r) for r in rows]


@router.post(
    "",
    response_model=WatchlistOut,
    status_code=status.HTTP_201_CREATED,
    responses={400: {"model": ErrorResponse}},
    summary="Create Watchlist",
)
def create_watchlist(
    payload: WatchlistCreate, db: Session = Depends(get_db)
) -> WatchlistOut:
    existing = db.query(Watchlist).filter(Watchlist.name == payload.name).first()
    if existing:
        raise ValidationDomainError(f"Watchlist '{payload.name}' already exists.")
    wl = Watchlist(name=payload.name, description=payload.description)
    db.add(wl)
    db.commit()
    db.refresh(wl)
    return WatchlistOut.model_validate(wl)


@router.post(
    "/{watchlist_id}/stocks",
    response_model=SavedStockOut,
    status_code=status.HTTP_201_CREATED,
    responses={404: {"model": ErrorResponse}},
    summary="Save Stock to Watchlist",
)
def add_stock_to_watchlist(
    watchlist_id: int,
    payload: SavedStockCreate,
    db: Session = Depends(get_db),
) -> SavedStockOut:
    wl = db.query(Watchlist).filter(Watchlist.id == watchlist_id).first()
    if not wl:
        raise ResourceNotFoundError(f"Watchlist {watchlist_id} was not found.")

    existing = (
        db.query(SavedStock)
        .filter(
            SavedStock.watchlist_id == watchlist_id,
            SavedStock.symbol == payload.symbol,
        )
        .first()
    )
    if existing:
        return SavedStockOut.model_validate(existing)

    saved = SavedStock(
        watchlist_id=watchlist_id,
        symbol=payload.symbol,
        company_name=payload.company_name or payload.symbol,
        notes=payload.notes,
    )
    db.add(saved)
    db.commit()
    db.refresh(saved)
    return SavedStockOut.model_validate(saved)


@router.delete(
    "/{watchlist_id}/stocks/{symbol}",
    responses={404: {"model": ErrorResponse}},
    summary="Remove Saved Stock",
)
def remove_stock_from_watchlist(
    watchlist_id: int,
    symbol: str,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    clean = symbol.strip().upper()
    saved = (
        db.query(SavedStock)
        .filter(SavedStock.watchlist_id == watchlist_id, SavedStock.symbol == clean)
        .first()
    )
    if not saved:
        raise ResourceNotFoundError(
            f"Stock '{clean}' was not found in watchlist {watchlist_id}."
        )
    db.delete(saved)
    db.commit()
    return {"status": "deleted", "symbol": clean}

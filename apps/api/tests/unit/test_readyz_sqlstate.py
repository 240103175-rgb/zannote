import asyncpg
import sqlalchemy.exc as sa_exc
from sqlalchemy.dialects.postgresql.asyncpg import AsyncAdapt_asyncpg_dbapi as Dbapi

from app.api.routes.health import _sqlstate


def _wrapped(inner: Exception) -> sa_exc.DBAPIError:
    try:
        try:
            raise inner
        except Exception as e:
            raise Dbapi.ProgrammingError("adapted") from e  # type: ignore[no-untyped-call]
    except Exception as adapted:
        return sa_exc.ProgrammingError("SELECT 1", {}, adapted)


def test_sqlstate_is_extracted_from_wrapped_asyncpg_error() -> None:
    err = _wrapped(asyncpg.exceptions.DuplicatePreparedStatementError("x"))
    assert _sqlstate(err) == "42P05"


def test_sqlstate_is_none_for_non_db_error() -> None:
    assert _sqlstate(ValueError("boom")) is None

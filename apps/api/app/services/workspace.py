"""The review workspace (#346): decisions, the working draft, versions, comments, activity.

The uploaded contract is never modified. The working draft is the original text with every
accepted suggestion and every user edit applied; a version is a snapshot of that draft and of
the decisions behind it. Restoring a version re-applies its decisions and creates a new
version, so history only grows.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Iterable, Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AppUser,
    ClauseFinding,
    ContractReview,
    ReviewComment,
    ReviewEvent,
    ReviewVersion,
    Source,
)

DRAFT_CHANGING = ("accepted", "edited")
NUMBER_PREFIX = re.compile(r"^\s*\d{1,3}(?:\.\d{1,3}){0,3}\.?\s+")


class WorkspaceError(ValueError):
    """A request the workspace refuses; the message is the API error code."""


def _replacement(f: Any) -> str | None:
    if f.decision == "edited" and f.edited_text:
        return str(f.edited_text)
    if f.decision == "accepted" and f.suggestion:
        return str(f.suggestion)
    return None


def _keep_number(original: str, new: str) -> str:
    """The model rewrites a clause without its number; the draft keeps "2.1." in place."""
    m = NUMBER_PREFIX.match(original)
    if m and not NUMBER_PREFIX.match(new):
        return m.group(0) + new.strip()
    return new.strip()


def build_draft(original: str, findings: Iterable[Any]) -> str:
    """Original text with accepted suggestions and user edits applied (pure; unit-tested)."""
    clauses, added = [], []
    for f in findings:
        new = _replacement(f)
        if new is None:
            continue
        if getattr(f, "kind", "clause") == "missing":
            added.append(new.strip())
        else:
            clauses.append((f.char_start, f.char_end, _keep_number(f.clause_text, new)))
    out = original
    last = len(original) + 1
    for start, end, new in sorted(clauses, reverse=True):
        if 0 <= start <= end <= len(out) and end <= last:  # overlapping spans: first one wins
            out = out[:start] + new + out[end:]
            last = start
    if added:
        out = out.rstrip() + "\n\n" + "\n\n".join(added) + "\n"
    return out


def snapshot(findings: Iterable[ClauseFinding]) -> dict[str, Any]:
    return {
        str(f.id): {"decision": f.decision, "edited_text": f.edited_text}
        for f in findings
        if f.decision
    }


async def findings_of(session: AsyncSession, review_id: uuid.UUID) -> list[ClauseFinding]:
    return list(
        await session.scalars(
            select(ClauseFinding)
            .where(ClauseFinding.review_id == review_id)
            .order_by(ClauseFinding.ord)
        )
    )


async def original_text(session: AsyncSession, review: ContractReview) -> str:
    return await session.scalar(select(Source.raw_text).where(Source.id == review.source_id)) or ""


async def current_draft(session: AsyncSession, review: ContractReview) -> str:
    return build_draft(await original_text(session, review), await findings_of(session, review.id))


def record(
    session: AsyncSession,
    review_id: uuid.UUID,
    user_id: uuid.UUID | None,
    action: str,
    finding_id: uuid.UUID | None = None,
    **detail: Any,
) -> None:
    session.add(
        ReviewEvent(
            review_id=review_id,
            finding_id=finding_id,
            user_id=user_id,
            action=action,
            detail=detail,
        )
    )


async def add_version(
    session: AsyncSession,
    review: ContractReview,
    kind: str,
    label: str,
    user_id: uuid.UUID | None,
) -> ReviewVersion:
    findings = await findings_of(session, review.id)
    last = await session.scalar(
        select(func.max(ReviewVersion.n)).where(ReviewVersion.review_id == review.id)
    )
    v = ReviewVersion(
        review_id=review.id,
        n=(last or 0) + 1,
        kind=kind,
        label=label[:200],
        text=build_draft(await original_text(session, review), findings),
        decisions=snapshot(findings),
        user_id=user_id,
    )
    session.add(v)
    await session.flush()
    return v


async def ensure_initial_version(session: AsyncSession, review: ContractReview) -> None:
    has = await session.scalar(
        select(func.count()).select_from(ReviewVersion).where(ReviewVersion.review_id == review.id)
    )
    if not has:
        await add_version(session, review, "initial", "", None)


def apply_patch(
    f: ClauseFinding, decision: str | None, edited: str | None, reason: str | None
) -> None:
    """Validate and apply one decision change to a finding (pure; unit-tested)."""
    if edited is not None:
        f.edited_text = edited.strip() or None
    if reason is not None:
        f.reject_reason = reason.strip() or None
    if decision is None:
        return
    if decision == "edited" and not f.edited_text:
        raise WorkspaceError("edited_text_required")
    if decision == "accepted" and f.kind == "missing" and not f.suggestion:
        raise WorkspaceError("nothing_to_accept")
    f.decision = None if decision == "open" else decision
    f.decided_at = None if decision == "open" else datetime.now(UTC)


async def decide(
    session: AsyncSession,
    review: ContractReview,
    findings: Sequence[ClauseFinding],
    *,
    user_id: uuid.UUID,
    decision: str | None,
    edited: str | None = None,
    reason: str | None = None,
    note: str | None = None,
) -> None:
    """One or many findings: apply, log, and snapshot a version when the draft changed."""
    before = await current_draft(session, review)
    for f in findings:
        old = f.decision or "open"
        apply_patch(f, decision, edited, reason)
        if note is not None:
            f.note = note.strip() or None
        if len(findings) == 1:
            record(session, review.id, user_id, "decision", f.id, old=old, new=f.decision or "open")
    if len(findings) > 1:
        record(session, review.id, user_id, "bulk", None, new=decision, count=len(findings))
    await session.flush()
    if await current_draft(session, review) != before:
        await ensure_initial_version(session, review)
        kind = "bulk" if len(findings) > 1 else ("edit" if decision == "edited" else "accept")
        label = "" if len(findings) > 1 else findings[0].path
        await add_version(session, review, kind, label, user_id)
    await session.commit()


async def _last_undoable(
    session: AsyncSession, review_id: uuid.UUID, finding_id: uuid.UUID
) -> ReviewEvent | None:
    """The newest decision on this finding that no later undo has already reverted."""
    events = await session.scalars(
        select(ReviewEvent)
        .where(
            ReviewEvent.review_id == review_id,
            ReviewEvent.finding_id == finding_id,
            ReviewEvent.action.in_(("decision", "undo")),
        )
        .order_by(ReviewEvent.created_at.desc(), ReviewEvent.id.desc())
    )
    undone: set[str] = set()
    for e in events:
        if e.action == "undo":
            undone.add(str(e.detail.get("undoes")))
        elif str(e.id) not in undone:
            return e
    return None


async def undo_decision(
    session: AsyncSession, review: ContractReview, f: ClauseFinding, user_id: uuid.UUID
) -> None:
    """Revert the finding's latest decision to the one before it (#404).

    Persisted like any decision and logged as "undo" next to the decision it reverts: the
    history keeps both, nothing is erased. Repeating it walks further back."""
    target = await _last_undoable(session, review.id, f.id)
    if target is None:
        raise WorkspaceError("nothing_to_undo")
    before = await current_draft(session, review)
    old, prev = f.decision or "open", str(target.detail.get("old") or "open")
    f.decision = None if prev == "open" else prev
    f.decided_at = None if prev == "open" else datetime.now(UTC)
    record(session, review.id, user_id, "undo", f.id, undoes=str(target.id), old=old, new=prev)
    await session.flush()
    if await current_draft(session, review) != before:
        await ensure_initial_version(session, review)
        await add_version(session, review, "undo", f.path, user_id)
    await session.commit()


async def restore(
    session: AsyncSession, review: ContractReview, n: int, user_id: uuid.UUID
) -> ReviewVersion:
    old = await session.scalar(
        select(ReviewVersion).where(ReviewVersion.review_id == review.id, ReviewVersion.n == n)
    )
    if old is None:
        raise WorkspaceError("version_not_found")
    for f in await findings_of(session, review.id):
        snap = old.decisions.get(str(f.id))
        f.decision = snap["decision"] if snap else None
        f.decided_at = datetime.now(UTC) if snap else None
        if snap and snap.get("edited_text"):
            f.edited_text = snap["edited_text"]
    await session.flush()
    v = await add_version(session, review, "restore", str(n), user_id)
    record(session, review.id, user_id, "restore", None, version=n, new_version=v.n)
    await session.commit()
    return v


# ---- comments --------------------------------------------------------------------------------


async def comments(session: AsyncSession, review_id: uuid.UUID) -> list[tuple[ReviewComment, str]]:
    rows = await session.execute(
        select(ReviewComment, AppUser.display_name)
        .join(AppUser, AppUser.id == ReviewComment.user_id)
        .where(ReviewComment.review_id == review_id)
        .order_by(ReviewComment.created_at)
    )
    return [(c, name) for c, name in rows]


async def finding_in_review(
    session: AsyncSession, review_id: uuid.UUID, finding_id: uuid.UUID | None
) -> None:
    if finding_id is None:
        return
    ok = await session.scalar(
        select(func.count())
        .select_from(ClauseFinding)
        .where(ClauseFinding.id == finding_id, ClauseFinding.review_id == review_id)
    )
    if not ok:
        raise WorkspaceError("finding_not_found")


async def own_comment(
    session: AsyncSession, review_id: uuid.UUID, comment_id: uuid.UUID, user_id: uuid.UUID
) -> ReviewComment:
    c = await session.get(ReviewComment, comment_id)
    if c is None or c.review_id != review_id:
        raise WorkspaceError("comment_not_found")
    if c.user_id != user_id:
        raise WorkspaceError("not_comment_author")
    return c


async def events(
    session: AsyncSession, review_id: uuid.UUID, limit: int
) -> list[tuple[ReviewEvent, str | None]]:
    rows = await session.execute(
        select(ReviewEvent, AppUser.display_name)
        .outerjoin(AppUser, AppUser.id == ReviewEvent.user_id)
        .where(ReviewEvent.review_id == review_id)
        .order_by(ReviewEvent.created_at.desc())
        .limit(limit)
    )
    return [(e, name) for e, name in rows]

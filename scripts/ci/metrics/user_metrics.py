"""Anonymized user-acquisition metrics, run inside the prod api pod (#464).

Read-only: one READ ONLY transaction, SELECTs only. Prints aggregate counts as JSON, never an
email, name or id. The CI log is public, so nothing personal may leave this script.

Exclusion classes (first match wins): team (ZN_ADMINS + EXCLUDE_IDS), test/automated,
university/course domain, duplicate (same normalized email or same browser as an earlier account).
"""

import asyncio
import json
import os
import re
from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from app.db import get_engine
from app.services.library import LIBRARY_USER_ID

LIBRARY_USER = str(LIBRARY_USER_ID)
TEST_DOMAINS = ("zannote.kz", "load.zannote.kz", "example.com", "example.org", "test.com", "test.kz")
TEST_LOCAL = re.compile(r"^(smoke|e2e|test|load|ci|demo|qa|bot)[-_.+0-9]|^(test|demo|qa)$")
TEST_NAMES = re.compile(r"\b(ci smoke|ci studio smoke|e2e|load test|smoke)\b", re.I)
UNI = re.compile(r"(\.edu\.kz$|\.edu$|sdu|^stu\.|\.ac\.)")
PUBLIC = {"gmail.com", "googlemail.com", "mail.ru", "inbox.ru", "list.ru", "bk.ru", "yandex.ru",
          "yandex.kz", "ya.ru", "icloud.com", "me.com", "outlook.com", "hotmail.com", "live.com",
          "yahoo.com", "proton.me", "protonmail.com"}

USERS = """
select u.id::text, lower(u.email), u.display_name, u.google_sub is not null, u.password_hash is not null,
       u.created_at, u.deleted_at is not null, u.visitor_id::text,
       coalesce(v.utm_source, case when v.id is null then 'untracked' else 'direct' end),
       exists(select 1 from contract_review r where r.user_id=u.id and r.status='done'),
       exists(select 1 from contract_review r where r.user_id=u.id),
       exists(select 1 from question q join answer a on a.question_id=q.id
              where q.user_id=u.id and a.status='ok'),
       exists(select 1 from question q where q.user_id=u.id),
       exists(select 1 from question q where q.user_id=u.id and q.created_at>=u.created_at+interval '7 days')
       or exists(select 1 from contract_review r where r.user_id=u.id and r.created_at>=u.created_at+interval '7 days'),
       coalesce((select s.plan::text from subscription s where s.user_id=u.id and s.status in ('active','trialing')), 'free'),
       (select count(*) from payment p where p.user_id=u.id)
from app_user u left join visit v on v.id=u.visitor_id
where u.id::text <> :lib
order by u.created_at
"""


def norm(email: str) -> str:
    local, _, dom = email.partition("@")
    local = local.split("+", 1)[0]
    if dom in ("gmail.com", "googlemail.com"):
        local, dom = local.replace(".", ""), "gmail.com"
    return f"{local}@{dom}"


def classify(row, team: set[str], seen_mail: set[str], seen_browser: set[str]) -> str:
    uid, email, name, *_ = row
    local, _, dom = email.partition("@")
    browser = row[7]
    if uid in team or email in team:
        cls = "team"
    elif dom in TEST_DOMAINS or dom.endswith(".zannote.kz") or TEST_LOCAL.search(local) or TEST_NAMES.search(name or ""):
        cls = "test_or_automated"
    elif UNI.search(dom):
        cls = "university_or_course_domain"
    elif norm(email) in seen_mail or (browser and browser in seen_browser):
        cls = "duplicate"
    else:
        cls = "external_candidate"
    seen_mail.add(norm(email))
    if browser:
        seen_browser.add(browser)
    return cls


async def main() -> None:
    team = {e.strip().lower() for e in (os.environ.get("ZN_ADMINS", "") + "," +
                                        os.environ.get("EXCLUDE_IDS", "")).split(",") if e.strip()}
    now = datetime.now(UTC)
    async with get_engine().connect() as conn:
        await conn.execute(text("set transaction read only"))
        await conn.execute(text("set local statement_timeout = '20s'"))
        rows = (await conn.execute(text(USERS), {"lib": LIBRARY_USER})).all()
        visits = dict((await conn.execute(text(
            "select coalesce(utm_source,'direct'), count(*) from visit group by 1"))).all())
        await conn.rollback()
    by_class: Counter[str] = Counter()
    ext = []
    seen_mail: set[str] = set()
    seen_browser: set[str] = set()
    deleted = 0
    for r in rows:
        if r[6]:
            deleted += 1
            continue
        c = classify(r, team, seen_mail, seen_browser)
        by_class[c] += 1
        if c == "external_candidate":
            ext.append(r)
    eligible = [r for r in ext if r[5] <= now - timedelta(days=7)]
    activated = [r for r in ext if r[9] or r[11]]
    out = {
        "measured_at_utc": now.isoformat(timespec="seconds"),
        "polar_mode": os.environ.get("ZN_POLAR_MODE", ""),
        "accounts_total_incl_deleted": len(rows),
        "accounts_deleted": deleted,
        "accounts_active_by_class": dict(by_class),
        "external": {
            "signups": len(ext),
            "first_signup_date": min((r[5] for r in ext), default=now).date().isoformat() if ext else None,
            "last_signup_date": max((r[5] for r in ext), default=now).date().isoformat() if ext else None,
            "auth_google": sum(1 for r in ext if r[3]),
            "auth_password": sum(1 for r in ext if r[4] and not r[3]),
            "email_public_provider": sum(1 for r in ext if r[1].partition("@")[2] in PUBLIC),
            "email_other_domain": sum(1 for r in ext if r[1].partition("@")[2] not in PUBLIC),
            "started_contract_review": sum(1 for r in ext if r[10]),
            "finished_first_contract_review": sum(1 for r in ext if r[9]),
            "asked_question": sum(1 for r in ext if r[12]),
            "cited_answer": sum(1 for r in ext if r[11]),
            "activated": len(activated),
            "no_activity": sum(1 for r in ext if not (r[10] or r[12])),
            "d7_eligible": len(eligible),
            "d7_returned": sum(1 for r in eligible if r[13]),
            "by_source": dict(Counter(r[8] for r in ext)),
            "activated_by_source": dict(Counter(r[8] for r in activated)),
            "plans": dict(Counter(r[14] for r in ext)),
            "with_payments": sum(1 for r in ext if r[15]),
            "signups_by_week": dict(sorted(Counter(r[5].strftime("%G-W%V") for r in ext).items())),
        },
        "visits_by_first_touch_source_all": visits,
        "all_active_accounts_plans": dict(Counter(r[14] for r in rows if not r[6])),
    }
    print("USER_METRICS_JSON " + json.dumps(out, sort_keys=True))


asyncio.run(main())

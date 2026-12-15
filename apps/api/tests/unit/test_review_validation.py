import uuid

from app.integrations.gemini import Judgement
from app.models import Verdict
from app.services.retrieval import Retrieved
from app.services.review import validate_judgement

CLAUSE = "3.1. Продолжительность рабочего времени составляет 48 часов в неделю."
CHUNKS = [
    Retrieved(
        chunk_id=uuid.uuid4(),
        score=1.0,
        path="Глава 6 > Статья 68",
        text="1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.",
    )
]


def j(verdict: str, sentences: list[dict[str, object]], quote: str = "") -> Judgement:
    return Judgement(verdict, sentences, quote, 10, 5, "test")


def test_supported_conflict_is_kept_with_quote() -> None:
    verdict, payload, quote = validate_judgement(
        j(
            "conflict",
            [{"text": "Статья 68 ограничивает неделю 40 часами.", "sources": [1]}],
            "48 часов в неделю",
        ),
        CLAUSE,
        CHUNKS,
        0.3,
    )
    assert verdict == Verdict.conflict
    assert payload == [
        {"text": "Статья 68 ограничивает неделю 40 часами.", "chunk_ids": [str(CHUNKS[0].chunk_id)]}
    ]
    assert quote == "48 часов в неделю"


def test_hallucinated_article_downgrades_to_not_covered() -> None:
    out = validate_judgement(
        j("conflict", [{"text": "Нарушена статья 999.", "sources": [1]}], "48 часов"),
        CLAUSE,
        CHUNKS,
        0.3,
    )
    assert out == (Verdict.not_covered, [], None)


def test_verdict_without_citations_is_not_trusted() -> None:
    assert validate_judgement(j("compliant", []), CLAUSE, CHUNKS, 0.3) == (
        Verdict.not_covered,
        [],
        None,
    )
    out = validate_judgement(
        j("compliant", [{"text": "Всё хорошо.", "sources": [7]}]), CLAUSE, CHUNKS, 0.3
    )
    assert out[0] == Verdict.not_covered


def test_paraphrased_quote_is_dropped() -> None:
    _, _, quote = validate_judgement(
        j("conflict", [{"text": "Превышена норма.", "sources": [1]}], "сорок восемь часов"),
        CLAUSE,
        CHUNKS,
        0.3,
    )
    assert quote is None


def test_unknown_or_unchecked_verdict_is_not_covered() -> None:
    assert validate_judgement(j("illegal", []), CLAUSE, CHUNKS, 0.3)[0] == Verdict.not_covered
    assert validate_judgement(j("unchecked", []), CLAUSE, CHUNKS, 0.3)[0] == Verdict.not_covered


def test_suggestion_only_for_a_conflict_that_changes_the_clause() -> None:
    from app.services.review import clean_suggestion

    fixed = "3.1. Продолжительность рабочего времени составляет 40 часов в неделю."
    assert clean_suggestion(Verdict.conflict, f"  {fixed} ", CLAUSE) == fixed
    assert clean_suggestion(Verdict.compliant, fixed, CLAUSE) is None
    assert clean_suggestion(Verdict.not_covered, fixed, CLAUSE) is None
    assert clean_suggestion(Verdict.conflict, "", CLAUSE) is None
    assert clean_suggestion(Verdict.conflict, CLAUSE.upper(), CLAUSE) is None  # nothing changed

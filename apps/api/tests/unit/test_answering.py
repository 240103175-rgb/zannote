import uuid

from app.services.answering import build_prompt, validate_citations
from app.services.retrieval import (
    Retrieved,
    build_tsquery,
    is_sufficient,
    rrf_fuse,
    search_terms,
)


def _chunk(path: str, text: str) -> Retrieved:
    return Retrieved(chunk_id=uuid.uuid4(), score=0.1, path=path, text=text, source_title="ТК РК")


CHUNKS = [
    _chunk("Статья 52", "Не допускается расторжение в период временной нетрудоспособности."),
    _chunk("Статья 53", "Работник вправе расторгнуть договор, предупредив за один месяц."),
]


def test_valid_sentences_kept() -> None:
    v = validate_citations(
        [{"text": "Согласно статье 52, увольнять на больничном нельзя.", "sources": [1]}],
        CHUNKS,
        0.3,
    )
    assert not v.refused
    assert v.sentences[0].chunk_ids == [str(CHUNKS[0].chunk_id)]


def test_hallucinated_article_number_is_dropped() -> None:
    v = validate_citations(
        [
            {"text": "Согласно статье 52 нельзя.", "sources": [1]},
            {"text": "А статья 99 разрешает.", "sources": [1]},
        ],
        CHUNKS,
        0.6,
    )
    assert v.dropped == 1
    assert [s.text for s in v.sentences] == ["Согласно статье 52 нельзя."]


def test_out_of_range_and_missing_sources_dropped_and_refused() -> None:
    v = validate_citations(
        [{"text": "a", "sources": [7]}, {"text": "b", "sources": []}], CHUNKS, 0.3
    )
    assert v.refused and v.dropped == 2


def test_kazakh_article_mention_supported() -> None:
    chunks = [_chunk("52-бап", "Жұмыс берушінің бастамасы бойынша бұзу.")]
    v = validate_citations([{"text": "52-бапқа сәйкес болмайды.", "sources": [1]}], chunks, 0.3)
    assert not v.refused


def test_empty_model_output_refuses() -> None:
    assert validate_citations([], CHUNKS, 0.3).refused


def test_prompt_numbers_sources() -> None:
    p = build_prompt("Можно ли уволить?", CHUNKS)
    assert "[1] ТК РК — Статья 52" in p and "[2] ТК РК — Статья 53" in p


def test_rrf_prefers_items_in_both_lists() -> None:
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    rows = [("vec", a, 1, 0.9), ("vec", b, 2, 0.8), ("fts", b, 1, None), ("fts", c, 2, None)]
    fused = rrf_fuse(rows, 3)
    assert fused[0].chunk_id == b and fused[0].in_fts


def test_grounding_gate() -> None:
    low = [Retrieved(chunk_id=uuid.uuid4(), score=0.01, sim=0.1)]
    assert not is_sufficient(low, 0.3)
    assert is_sufficient([Retrieved(chunk_id=uuid.uuid4(), score=0.01, in_fts=True)], 0.3)
    assert not is_sufficient([], 0.3)


def test_tsquery_keeps_numbers_and_prefixes() -> None:
    assert build_tsquery("Статья 52 расторжение!") == "статья:* | 52 | растор:*"
    assert build_tsquery("a; DROP") == "drop:*"


def test_all_russian_case_forms_of_statya_are_checked() -> None:
    for form in ("статья 99", "статьи 99", "статье 99", "статью 99", "статьей 99", "ст. 99"):
        v = validate_citations([{"text": f"См. {form}.", "sources": [1]}], CHUNKS, 0.0)
        assert v.refused, form


def test_tsquery_drops_question_words() -> None:
    """#236: 'сколько'/'можно'/'длится' match hundreds of articles and crowd out the answer."""
    q = build_tsquery("Сколько дней длится ежегодный оплачиваемый отпуск?")
    assert q == "дней:* | ежегод:* | оплачи:* | отпуск:*"
    assert build_tsquery("Можно ли уволить работника?") == "уволит:* | работн:*"
    assert build_tsquery("Еңбек демалысы қанша күн?") == "еңбек:* | демалы:* | күн:*"


def test_search_terms_drop_endings_and_contract_values() -> None:
    terms = search_terms("Испытательный срок устанавливается сроком 6 месяцев")
    assert "срок:*" in terms and "месяц:*" in terms  # "сроком" must find "срок"
    assert "6" not in terms  # the clause's own value, not an article number
    assert "52" in search_terms("Что говорит статья 52?")


def test_search_terms_translate_everyday_words() -> None:
    terms = search_terms("Можно ли уволить работника на больничном?")
    assert "расторж:*" in terms and "нетрудосп:*" in terms
    assert search_terms("a; DROP") == ["drop:*"]


def test_question_retry_only_when_a_second_attempt_fits_the_budget() -> None:
    """#307: a quick overload error (19 s) is retried; a slow one would cross the 60 s ingress."""
    from app.services.qa import retry_fits

    assert retry_fits(elapsed_s=19, attempt_s=19, wait_s=2, budget_s=50)
    assert not retry_fits(elapsed_s=30, attempt_s=30, wait_s=2, budget_s=50)

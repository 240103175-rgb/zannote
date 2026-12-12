from app.services.clauses import MAX_CLAUSE_CHARS, split_contract

CONTRACT = """ТРУДОВОЙ ДОГОВОР № 17
г. Алматы, 12.12.2026

1. Предмет договора
1.1. Работник принимается на должность менеджера по продажам.
1.2. Место работы: г. Алматы.
2. Рабочее время
2.1. Продолжительность рабочего времени составляет 48 часов в неделю.
2.2. Работнику предоставляется ежегодный отпуск продолжительностью 14 календарных дней.
"""


def test_leaves_are_clauses_and_headings_become_paths() -> None:
    clauses = split_contract(CONTRACT)
    assert [c.path for c in clauses] == [
        "1. Предмет договора > п. 1.1",
        "1. Предмет договора > п. 1.2",
        "2. Рабочее время > п. 2.1",
        "2. Рабочее время > п. 2.2",
    ]
    assert [c.ord for c in clauses] == [0, 1, 2, 3]


def test_offsets_index_the_original_text() -> None:
    for c in split_contract(CONTRACT):
        assert CONTRACT[c.char_start : c.char_end] == c.text
    assert split_contract(CONTRACT)[2].text.startswith("2.1. Продолжительность")


def test_dates_and_preamble_are_not_clauses() -> None:
    assert all("12.12.2026" not in c.text for c in split_contract(CONTRACT))


def test_flat_numbering_without_headings() -> None:
    text = "1. Стороны обязуются хранить тайну.\n2. Договор действует один год.\n"
    assert [c.path for c in split_contract(text)] == ["п. 1", "п. 2"]


def test_unnumbered_contract_falls_back_to_paragraphs() -> None:
    text = "Работник обязан соблюдать правила.\n\nРаботодатель выплачивает зарплату ежемесячно."
    clauses = split_contract(text)
    assert [c.path for c in clauses] == ["Абзац 1", "Абзац 2"]
    assert all(text[c.char_start : c.char_end] == c.text for c in clauses)


def test_long_clause_is_split_on_sentences() -> None:
    body = "Работник обязан соблюдать трудовую дисциплину и правила внутреннего распорядка. " * 40
    text = f"1. Общие положения\n1.1. {body}\n1.2. Короткий пункт договора."
    clauses = split_contract(text)
    long_parts = [c for c in clauses if c.path.startswith("1. Общие положения > п. 1.1")]
    assert len(long_parts) >= 2
    assert all(len(c.text) <= MAX_CLAUSE_CHARS for c in long_parts)
    assert "(часть 1)" in long_parts[0].path


def test_tiny_fragments_are_dropped() -> None:
    assert split_contract("1. Да.\n2. Нет.\n") == []

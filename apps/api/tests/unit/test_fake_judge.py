from app.integrations.fake_judge import amounts, judge, limits, parse_number

ART68 = (
    "Глава 6 > Статья 68",
    "1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.",
)
ART36 = (
    "Статья 36",
    "2. Испытательный срок включается в трудовой стаж работника и не может превышать три месяца.",
)
ART56 = (
    "Статья 56",
    "1. Работник вправе расторгнуть трудовой договор, предупредив работодателя письменно не менее чем за один месяц.",
)


def test_parse_number_digits_and_russian_words() -> None:
    assert parse_number(["48"]) == (48, 1)
    assert parse_number(["сорока", "часов"]) == (40, 1)
    assert parse_number(["тридцати", "шести"]) == (36, 2)
    assert parse_number(["трёх"]) == (3, 1)
    assert parse_number(["работник"]) is None


def test_amounts_keep_unit_and_period() -> None:
    found = amounts("неделя 48 часов в неделю, отпуск 14 календарных дней, за один месяц")
    assert [(a.value, a.unit, a.period) for a in found] == [
        (48, "hour", "week"),
        (14, "day", None),
        (1, "month", None),
    ]


def test_limits_detect_max_and_min() -> None:
    assert [(k, a.value, a.unit) for k, a, _ in limits(ART68[1])] == [("max", 40, "hour")]
    assert [(k, a.value, a.unit) for k, a, _ in limits(ART56[1])] == [("min", 1, "month")]


def test_conflict_quotes_the_clause_and_cites_the_article() -> None:
    verdict, expl, quote = judge("3.1. Рабочая неделя составляет 48 часов в неделю.", [ART68])
    assert verdict == "conflict"
    assert quote == "48 часов в неделю"
    assert expl == [{"text": expl[0]["text"], "sources": [1]}]
    assert "Статья 68" in expl[0]["text"]


def test_word_number_limit_is_enforced() -> None:
    assert judge("Испытательный срок — 6 месяцев.", [ART36])[0] == "conflict"
    assert judge("Испытательный срок — 2 месяца.", [ART36])[0] == "compliant"


def test_different_period_is_not_compared() -> None:
    assert judge("Смена длится 12 часов в день.", [ART68])[0] == "not_covered"


def test_never_approves_text_it_cannot_check() -> None:
    assert judge("Работник принимается на должность менеджера.", [ART36]) == ("not_covered", [], "")
    assert judge("Отпуск 48 часов в неделю", []) == ("not_covered", [], "")


def test_conflict_comes_with_a_rewrite_that_meets_the_limit() -> None:
    from app.integrations.fake_judge import judge_with_rewrite

    clause = "3.1. Рабочая неделя составляет 48 часов в неделю."
    *_, rewrite = judge_with_rewrite(clause, [ART68])
    assert rewrite == "3.1. Рабочая неделя составляет 40 часов в неделю."
    assert judge_with_rewrite("Испытательный срок — 2 месяца.", [ART36])[3] == ""

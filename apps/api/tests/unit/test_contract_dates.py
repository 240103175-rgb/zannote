from datetime import date

from app.services.contract_dates import contract_dates


def test_russian_heading_date_in_words_and_numeric_start() -> None:
    text = "ТРУДОВОЙ ДОГОВОР № 5\nг. Алматы «12» марта 2026 г.\n1. Работник приступает к работе с 01.04.2026."
    assert contract_dates(text) == {"signed_on": date(2026, 3, 12), "starts_on": date(2026, 4, 1)}


def test_may_is_not_confused_with_march() -> None:
    assert contract_dates("Договор от 3 мая 2025 года.")["signed_on"] == date(2025, 5, 3)
    assert contract_dates("г. Астана 7 марта 2025 года")["signed_on"] == date(2025, 3, 7)


def test_kazakh_dates_and_word_order() -> None:
    text = "ЕҢБЕК ШАРТЫ\nАлматы қ. 2026 жылғы 5 мамыр\nШарт 2026 жылғы 10 мамыр күшіне енеді"
    assert contract_dates(text) == {"signed_on": date(2026, 5, 5), "starts_on": date(2026, 5, 10)}


def test_nothing_is_guessed() -> None:
    # "с момента подписания" names no date: the start date stays unknown
    text = "Договор от 3 мая 2025 года. Договор вступает в силу с момента подписания."
    assert contract_dates(text)["starts_on"] is None
    assert contract_dates("Договор без дат.") == {"signed_on": None, "starts_on": None}
    assert contract_dates("Договор от 31.02.2026")["signed_on"] is None  # no such day


def test_a_date_deep_in_the_body_is_not_the_signing_date() -> None:
    text = (
        "ДОГОВОР ОКАЗАНИЯ УСЛУГ\n"
        + "Стороны договорились о следующем. " * 30
        + "Оплата до 10.10.2026."
    )
    assert contract_dates(text)["signed_on"] is None

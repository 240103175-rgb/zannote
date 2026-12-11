from app.services.chunker import MAX_CHARS, chunk_legal_text

RU = """ТРУДОВОЙ КОДЕКС РЕСПУБЛИКИ КАЗАХСТАН
Настоящий Кодекс регулирует трудовые отношения и иные отношения.

Глава 9. Прекращение трудового договора
Статья 52. Расторжение трудового договора по инициативе работодателя
1. Трудовой договор может быть расторгнут работодателем в случаях ликвидации работодателя.
2. Не допускается расторжение трудового договора по инициативе работодателя в период временной нетрудоспособности работника.

Статья 53. Расторжение трудового договора по инициативе работника
1. Работник вправе расторгнуть трудовой договор, предупредив работодателя не менее чем за один месяц.
"""

KK = """9-тарау. Еңбек шартын тоқтату
52-бап. Еңбек шартын жұмыс берушінің бастамасы бойынша бұзу
1. Еңбек шарты жұмыс беруші таратылған жағдайда бұзылуы мүмкін.
"""


def test_articles_become_chunks_with_chapter_path() -> None:
    chunks = chunk_legal_text(RU)
    paths = [c.path for c in chunks]
    assert paths[0] == "Преамбула"
    assert "Глава 9 > Статья 52" in paths
    assert "Глава 9 > Статья 53" in paths


def test_offsets_are_exact() -> None:
    for c in chunk_legal_text(RU):
        assert RU[c.char_start : c.char_end] == c.text


def test_kazakh_article_labels() -> None:
    chunks = chunk_legal_text(KK)
    assert chunks[0].path == "9-тарау > 52-бап"
    assert "бастамасы" in chunks[0].text


def test_long_article_split_by_paragraph_and_window() -> None:
    para = "слово " * 400  # ~2400 chars
    text = f"Статья 1. Длинная\n1. {para}\n2. {para}\n"
    chunks = chunk_legal_text(text)
    assert all(len(c.text) <= MAX_CHARS for c in chunks)
    assert any("п. 2" in c.path for c in chunks)
    assert [c.ord for c in chunks] == list(range(len(chunks)))


def test_unstructured_text_falls_back_to_windows() -> None:
    text = ("Договор аренды. " * 300).strip()
    chunks = chunk_legal_text(text)
    assert chunks[0].path == "Фрагмент 1"
    assert len(chunks) >= 2


def test_tiny_text_still_one_chunk() -> None:
    assert len(chunk_legal_text("кратко")) == 1

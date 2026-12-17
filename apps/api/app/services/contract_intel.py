"""Contract type, review perspectives and missing provisions (#346).

Classification is a transparent keyword score, not a model call: it is cheap, deterministic,
and says "low" confidence when two types score close, so the UI asks the user to confirm
instead of pretending to know. The user can always correct it.

Missing provisions are reported only with evidence: for each topic the contract does not
mention, retrieval looks for a norm in the notebook's own laws that *requires* such a term
(e.g. "трудовой договор должен содержать … место выполнения работы"). No such norm in the
knowledge base → nothing is reported, because "this is mandatory" would then be a guess.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

TYPES = (
    "employment",
    "service",
    "lease",
    "purchase",
    "supply",
    "loan",
    "nda",
    "partnership",
    "contractor",
    "other",
)

_SIGNALS: dict[str, tuple[str, ...]] = {
    "employment": (
        "трудов",
        "работник",
        "работодател",
        "еңбек",
        "жұмыскер",
        "жұмыс беруш",
        "должност",
    ),
    "service": ("оказани", "услуг", "исполнител", "заказчик", "қызмет көрсет"),
    "lease": ("аренд", "арендатор", "арендодател", "наймодател", "нанимател", "жалға"),
    "purchase": ("купли-продаж", "покупател", "продав", "сатып алу"),
    "supply": ("поставк", "поставщик", "жеткізу"),
    "loan": ("займ", "заём", "заем", "заимодав", "заемщик", "қарыз"),
    "nda": ("конфиденциальн", "неразглашени", "коммерческ тайн", "құпия"),
    "partnership": ("простого товарищества", "товарищ", "совместной деятельност", "серіктест"),
    "contractor": ("подряд", "подрядчик", "мердігер"),
}

PERSPECTIVES: dict[str, tuple[str, ...]] = {
    "employment": ("employee", "employer", "neutral"),
    "service": ("customer", "provider", "neutral"),
    "contractor": ("customer", "provider", "neutral"),
    "lease": ("tenant", "landlord", "neutral"),
    "purchase": ("buyer", "seller", "neutral"),
    "supply": ("buyer", "seller", "neutral"),
}
ALL_PERSPECTIVES = (
    "neutral",
    "employee",
    "employer",
    "customer",
    "provider",
    "tenant",
    "landlord",
    "buyer",
    "seller",
)
MODES = ("quick", "comprehensive", "compliance", "negotiation", "custom")


@dataclass(frozen=True)
class Classified:
    type: str
    confidence: str  # "high" | "low"
    scores: dict[str, int]


def classify(text: str) -> Classified:
    head = text[:6000].lower()
    scores = {t: sum(head.count(s) for s in sig) for t, sig in _SIGNALS.items()}
    ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
    (best, top), (_, second) = ranked[0], ranked[1]
    if top < 2:
        return Classified("other", "low", scores)
    sure = top >= 4 and top >= 2 * max(second, 1)
    return Classified(best, "high" if sure else "low", scores)


def perspectives_for(contract_type: str | None) -> tuple[str, ...]:
    return PERSPECTIVES.get(contract_type or "", ("neutral",))


# ---- quick mode: which clauses deserve the model's attention ---------------------------------

RISK_WORDS = re.compile(
    r"штраф|удерж|неустойк|пен[ия]|расторг|прекращ|ответственност|возмещ|компенсац|сверхуроч"
    r"|отпуск|испытательн|заработн|оклад|оплат|оплач|срок|уведомл|односторонн|айыппұл|жалақы|демалыс"
    # #390: pay, returns and rest days written without the stems above
    r"|возврат|обмен|выходн|праздничн|согласи|сверх",
    re.I,
)
HAS_NUMBER = re.compile(r"\d")
CLAUSE_NUMBER = re.compile(r"^\s*\d{1,3}(?:\.\d{1,3}){0,3}\.?\s+")


def is_risky(clause_text: str) -> bool:
    """Quick review judges only clauses with numbers or words that usually carry risk.
    The clause's own number ("2.2.") does not count."""
    body = CLAUSE_NUMBER.sub("", clause_text, count=1)
    return bool(HAS_NUMBER.search(body) or RISK_WORDS.search(body))


# ---- who the parties are ----------------------------------------------------------------------

# a company or an individual entrepreneur: "ТОО «…»", "АО", "ИП", Kazakh "ЖШС", "АҚ", "ЖК"
BUSINESS = re.compile(r"(?<![А-Яа-яЁё])(?:ТОО|АО|ПАО|ООО|ИП|ЖШС|АҚ|ЖК|LLP|JSC)(?![А-Яа-яЁё])")
# a person on one side: the consumer law, labour law and others protect them
PERSON = re.compile(
    r"физическ\w+\s+лиц|гражданин|гражданк|потребител|работник|жеке\s+тұлға|азамат|қызметкер",
    re.I,
)
CONSUMER_LAW = re.compile(r"защит\w*\s+прав\s+потребител|тұтынушылардың\s+құқықтарын", re.I)


def is_b2b(text: str) -> bool:
    """Both parties are businesses, so laws that protect a consumer do not govern the contract.
    Judged on the preamble, where the parties are named."""
    head = text[:1500]
    return len(BUSINESS.findall(head)) >= 2 and not PERSON.search(head)


def drop_consumer_law(chunks: list[Any], contract_text: str) -> list[Any]:
    """The Consumer Protection law protects a citizen buying for personal needs; between two
    companies it is not a norm to judge against (#390)."""
    if not is_b2b(contract_text):
        return chunks
    return [c for c in chunks if not CONSUMER_LAW.search(getattr(c, "source_title", "") or "")]


# ---- missing provisions -----------------------------------------------------------------------

REQUIRES = re.compile(
    r"(?:трудов\w*\s+договор\w*|договор\w*)\s+(?:должен|должны)\s+(?:содержать|быть\s+указан\w*)"
    r"|(?:в|В)\s+(?:трудовом\s+)?договоре\s+(?:должны\s+быть\s+)?указыва\w+"
    r"|содержани\w+\s+трудового\s+договора|существенн\w+\s+услови\w+"
    r"|шартта\s+\w*\s*көрсетілуге\s+тиіс",
    re.I,
)


@dataclass(frozen=True)
class Topic:
    key: str
    present: re.Pattern[str]  # the contract mentions it
    norm_stem: re.Pattern[str]  # the requiring norm names it
    query: str  # what retrieval asks the notebook's laws
    draft_ru: str
    draft_kk: str


def _rx(p: str) -> re.Pattern[str]:
    return re.compile(p, re.I)


_EMPLOYMENT = (
    Topic(
        "position",
        _rx(r"должност|професси|специальност|квалификац|в качестве|лауазым|кәсіп|ретінде"),
        _rx(r"должност|професси|специальност"),
        "трудовой договор должен содержать работу по должности профессии специальности",
        "Работник принимается на должность [укажите должность] в "
        "[укажите структурное подразделение].",
        "Қызметкер [лауазымын көрсетіңіз] лауазымына [бөлімшені көрсетіңіз] қабылданады.",
    ),
    Topic(
        "workplace",
        _rx(r"мест\w*\s+(?:работы|выполнения|нахождения)|жұмыс\s+орн|по\s+адресу"),
        _rx(r"мест\w*\s+выполнения\s+работы|место\s+работы"),
        "трудовой договор должен содержать место выполнения работы",
        "Место выполнения работы: [укажите адрес места работы].",
        "Жұмысты орындау орны: [жұмыс орнының мекенжайын көрсетіңіз].",
    ),
    Topic(
        "term",
        _rx(
            r"срок\w*\s+(?:действия\s+)?(?:трудового\s+)?договора|неопредел[её]нн\w+\s+срок|бессрочн|мерзім"
        ),
        _rx(r"срок\w*\s+трудового\s+договора|срок\w*\s+договора"),
        "трудовой договор должен содержать срок трудового договора",
        "Настоящий договор заключён на [неопределённый срок / определённый срок до ДД.ММ.ГГГГ].",
        "Осы шарт [белгісіз мерзімге / КК.АА.ЖЖЖЖ дейін белгілі бір мерзімге] жасалды.",
    ),
    Topic(
        "start_date",
        _rx(
            r"дат\w*\s+начала|приступ\w+\s+к\s+(?:работе|исполнению)|начал\w*\s+работы|жұмысқа\s+кіріс"
        ),
        _rx(r"дат\w*\s+начала\s+работы"),
        "трудовой договор должен содержать дату начала работы",
        "Работник приступает к работе с [ДД.ММ.ГГГГ].",
        "Қызметкер [КК.АА.ЖЖЖЖ] бастап жұмысқа кіріседі.",
    ),
    Topic(
        "working_time",
        _rx(r"рабоч\w+\s+(?:врем|недел|день|дня)|режим\w*\s+работы|жұмыс\s+уақыт|\d{1,2}[:.]\d{2}"),
        _rx(r"режим\w*\s+рабочего\s+времени|рабочего\s+времени"),
        "трудовой договор должен содержать режим рабочего времени и времени отдыха",
        "Работнику устанавливается [пятидневная] рабочая неделя "
        "продолжительностью [укажите часы] часов, "
        "время работы с [чч:мм] до [чч:мм], перерыв [укажите продолжительность].",
        "Қызметкерге ұзақтығы [сағатты көрсетіңіз] сағат [бес күндік] жұмыс аптасы белгіленеді.",
    ),
    Topic(
        "pay",
        _rx(r"заработн\w+\s+плат|оклад|оплат\w+\s+труда|жалақы|еңбекақы"),
        _rx(r"оплаты\s+труда|заработной\s+платы"),
        "трудовой договор должен содержать размер и условия оплаты труда",
        "Работнику устанавливается должностной оклад в размере [укажите сумму] тенге в месяц; "
        "заработная плата выплачивается не реже одного раза в месяц, не позднее [укажите число].",
        "Қызметкерге айына [соманы көрсетіңіз] теңге мөлшерінде лауазымдық жалақы белгіленеді.",
    ),
    Topic(
        "conditions",
        _rx(r"услови\w+\s+труда|вредн|опасн|еңбек\s+жағдай"),
        _rx(r"услови\w+\s+труда"),
        "трудовой договор должен содержать характеристику условий труда гарантии и компенсации",
        "Условия труда на рабочем месте: [нормальные / вредные / "
        "опасные — по результатам аттестации].",
        "Жұмыс орнындағы еңбек жағдайлары: [қалыпты / зиянды / қауіпті].",
    ),
    Topic(
        "duties",
        _rx(r"обязан|права\s+и\s+обязанности|міндет"),
        _rx(r"прав\w*\s+и\s+обязанност"),
        "трудовой договор должен содержать права и обязанности работника и работодателя",
        "Работник обязан: [перечислите обязанности]. "
        "Работодатель обязан: [перечислите обязанности].",
        "Қызметкер міндетті: [міндеттерін көрсетіңіз]. Жұмыс "
        "беруші міндетті: [міндеттерін көрсетіңіз].",
    ),
    Topic(
        "termination",
        _rx(r"расторж|прекращ|бұзу|тоқтат"),
        _rx(r"прекращени|расторжени|изменени\w+\s+и\s+прекращ"),
        "трудовой договор должен содержать порядок изменения и прекращения трудового договора",
        "Договор может быть изменён и прекращён по основаниям и в порядке, предусмотренным "
        "Трудовым кодексом Республики Казахстан.",
        "Шарт Қазақстан Республикасының Еңбек кодексінде көзделген негіздер мен тәртіп бойынша "
        "өзгертілуі және тоқтатылуы мүмкін.",
    ),
    Topic(
        "liability",
        _rx(r"ответственност|жауапкершілік"),
        _rx(r"ответственност\w*\s+сторон"),
        "трудовой договор должен содержать ответственность сторон",
        "Стороны несут ответственность за неисполнение обязательств по договору в соответствии с "
        "законодательством Республики Казахстан.",
        "Тараптар шарт бойынша міндеттемелерді орындамағаны үшін Қазақстан Республикасының "
        "заңнамасына сәйкес жауапты болады.",
    ),
)

TOPICS: dict[str, tuple[Topic, ...]] = {"employment": _EMPLOYMENT}
KK_LETTERS = re.compile(r"[әғқңөұүһі]", re.I)


def language_of(text: str) -> str:
    """ru / kk / mixed by the share of Kazakh-only letters among Cyrillic ones."""
    kk = len(KK_LETTERS.findall(text))
    cyr = len(re.findall(r"[а-яёәғқңөұүһі]", text, re.I)) or 1
    share = kk / cyr
    return "kk" if share > 0.04 else ("mixed" if share > 0.008 else "ru")


def missing_topics(contract_type: str | None, text: str) -> list[Topic]:
    return [t for t in TOPICS.get(contract_type or "", ()) if not t.present.search(text)]


def requires(norm_text: str, topic: Topic) -> bool:
    """The norm is a requirement on the contract's content and names this topic."""
    return bool(REQUIRES.search(norm_text) and topic.norm_stem.search(norm_text))


def draft_for(topic: Topic, contract_text: str) -> str:
    """Draft wording in the contract's own language; [brackets] are for the user to fill in."""
    kk = len(KK_LETTERS.findall(contract_text[:4000])) > 30
    return topic.draft_kk if kk else topic.draft_ru


PLACEHOLDER = re.compile(r"\[([^\]]+)\]")


def placeholders(draft: str) -> list[str]:
    return PLACEHOLDER.findall(draft)

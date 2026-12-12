# Changelog

Public, user-facing. Every entry links the feedback that triggered it and the issue/PR that
shipped it. Iteration-cycle entries record **feedback time → ship time** (target < 24 h).

## [Unreleased]
### Added
- **Built-in law library («Законы РК уже внутри»)**: the Labour Code, both parts of the Civil Code
  and the Entrepreneurial Code live inside ZanNote and are searched by every notebook; users add
  only their own documents. Refreshed nightly from the official publication, re-ingested only
  when a code changes. The product no longer sends users to any other site (ADR-0008).
- **New design — "a lawyer's desk"**: the landing shows your contract as a real sheet of paper on
  a lamp-green desk, marked up the way a meticulous lawyer does it: red-pen circles around what
  breaks the law, margin notes in handwriting with the article, a blue «ТЕКСЕРІЛДІ / ПРОВЕРЕНО»
  stamp; the norms lie next to it as index cards with a highlighter (hover a note → its card
  lifts). One drawing animation on load. Literata (headings, documents), Onest (UI) and Caveat
  (the pen), self-hosted with Kazakh glyphs. The app uses the same palette.
- **Contract review («Проверить договор»)**: add a law and your contract, and ZanNote checks every
  clause — «противоречит закону» / «соответствует» / «нормы в блокноте нет» — with the violating
  words underlined and the norm highlighted. Free: 3 reviews a month. Trigger: competitive
  research found a free official AI chat bot on adilet.zan.kz for general questions, so ZanNote
  focuses on the user's own documents (PRD v0.4).
- Notebooks over Kazakhstan laws (adilet.zan.kz links, PDF, DOCX, pasted text).
- Answers where every sentence cites the exact article/paragraph; clicking the citation opens the
  highlighted text. Questions outside your sources are refused instead of guessed.
- Sharing notebooks with viewer/editor roles; public links to verified answers.
- Telegram bot: ask your latest notebook from Telegram.
- Pricing: Free / Pro / Team.

<!-- Iteration template
## YYYY-MM-DD — <title> (iteration N)
- Feedback: <who/what, link to log or analytics> at HH:MM
- Shipped: #<issue> / PR #<n> at HH:MM next day (Δ = Xh)
- Announced to users: <Telegram channel post link>
-->

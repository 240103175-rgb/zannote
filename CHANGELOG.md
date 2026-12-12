# Changelog

Public, user-facing. Every entry links the feedback that triggered it and the issue/PR that
shipped it. Iteration-cycle entries record **feedback time → ship time** (target < 24 h).

## [Unreleased]
### Added
- **New design**: the landing now shows the product's job directly — a board where a contract is
  wired to the Labour Code clause by clause (verdict, underlined breach, highlighted norm), revealed
  by one scan animation. Kazakhstan-flag palette (sky blue for the product, the sun's gold as the
  highlighter, red only for breaches), Onest for the UI and Literata for documents, both
  self-hosted with Kazakh glyphs (no Google Fonts requests). Same tokens and verdict pills in the app.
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

# Competitive teardown & kill gate

Sources: public pages and news (links below). **Pricing, onboarding friction and retention hooks
must be completed from first-hand trials and sales calls** (columns marked ☐).

| | PRG (ИС «Параграф») + PRG.Komek | **Әділет «Цифровой помощник»** (Ministry of Justice, adilet.zan.kz + Telegram 119 Kenes) | Other free AI legal assistants (iPrav «Айтеке», LegalExpert.kz) | ChatGPT / Claude / Gemini (generic) | **ZanNote** |
|---|---|---|---|---|---|
| What it is | Largest legal reference system in KZ, 25+ years, Jurist/Buhgalter bundles, recently added an AI answer module | Official free AI chat bot on the national legal database: answers legal questions online and links to norms | Free chat bots that explain the law to citizens | General chat assistants | **Checks *your* contract clause by clause against the law**; Q&A over your notebook |
| Corpus | Full national database (millions of docs) | Full official database | Public laws | Training data + whatever you paste | Exactly the sources in the notebook (adilet + uploads) |
| Citations | Reference to the law | Links to norms (accuracy ☐ to measure in the benchmark) | Varies | Unverifiable, may invent article numbers | Every sentence → exact article/paragraph, opened in the viewer; refuses without a source |
| **Checks your contract against the law** | ☐ check | **No** — no document upload | No | Possible by pasting, no clause structure, no verifiable citations, data leaves KZ | **Yes** — every clause gets a verdict, the violating words are quoted, the norm is highlighted |
| Own documents (contracts, internal policies) | ☐ check | No | No | Yes, but data leaves KZ; confidentiality risk | Yes, hosted in KZ (kz1), never used for training |
| Collaboration | ☐ check | No | No | Personal chats | Shared notebooks, viewer/editor roles |
| Channel | Web, mobile app | Web + Telegram | Web/Telegram | Web/app | Web + Telegram |
| Price | ☐ from the price list / sales call | Free, no registration | Free | Free / ~$20 | Free (3 reviews) → 3 990 ₸ → 14 990 ₸ (to validate) |
| Onboarding friction | ☐ trial | None | Low | Low | Google sign-in, first review in < 2 min (to measure) |
| Retention hook | Daily legislative updates | — | — | — | Every new contract / contract template is reviewed again; team notebooks |

**Positioning (revised 12.12.2026 after finding the Әділет bot):** a general question about the
law ("can I fire someone on sick leave?") is already answered **for free by the state** on
adilet.zan.kz. Competing there is pointless — at best we are "as good as free". ZanNote's wedge
is the job the state bot cannot do: **"check *my* contract against the law, clause by clause,
with proof for every finding."** A lawyer spends 1–2 hours on a typical employment contract; the
review takes a minute and shows the exact clause and norm for each issue. Q&A stays as a
secondary feature over the same notebook. We do not claim the state bot's answers are worse —
that is measured in `docs/product/benchmark-vs-adilet.md`, not assumed.

Earlier wedge, kept for context: *"your contracts + the exact laws they depend on, answered with
clickable proof, shareable with your accountant, hosted in Kazakhstan."* Two context facts make the hosting point matter:
Kazakhstan's AI law (in force since 18 January 2026) puts control obligations on users of AI
systems, and lawyers have faced claims over confidential data uploaded to ChatGPT
(see sources). Both need to be **confirmed in interviews** as a buying reason; they are
hypotheses until then.

## Kill / pivot criteria (fixed before interviews)
| If after 15 interviews… | Then |
|---|---|
| < 8 confirm ≥ 2 h/week spent finding and verifying norms (H1) | pivot ICP → law students / exam prep on codes |
| < 5 mention distrust of chatbot citations, or "PRG.Komek already solves it" for ≥ 8 (H2) | pivot from "verifiable answers" to "Q&A over own contracts + compliance checklists" |
| 0 LOIs / deposits after 30 outreach contacts that reached a decision maker (H3) | re-price (per company instead of per seat) or B2B pilot with an accounting firm |
| ≥ 5 say "we already pay PRG and it's enough" | integrate: position as the team notebook on top of PRG documents (export/import) |

Sources: gov.kz (Ministry of Justice / akimat notices on the «Цифровой помощник» chat bot in ИПС
«Әділет», 2025), azattyq-ruhy.kz (the bot on adilet.zan.kz and in Telegram 119 Kenes bot),
gov.kz Karaganda (LegalExpert.kz launch), prg.kz, inbusiness.kz (PRG AI announcement, 2025), zakon.kz (PRG.Komek, 28.10.2025),
forbes.kz (iPrav), kapital.kz (Qazaqstan IGF 2026: claims over data uploaded to ChatGPT),
PwC Kazakhstan alert / chambers.com (AI law in force since 18.01.2026).

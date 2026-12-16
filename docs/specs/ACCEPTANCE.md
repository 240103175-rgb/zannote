# Acceptance criteria (Gherkin) → automated proof

| ID | Scenario | Proven by |
|---|---|---|
| AC1 | **Given** a notebook with the Labour Code **When** I ask about dismissal during sick leave **Then** every answer sentence has ≥ 1 citation, one of them to the relevant article | `test_core_flow_cited_answer`, E2E `ask a question and open the cited article` |
| AC2 | **Given** a citation **When** I click it **Then** the viewer opens that fragment and highlights the supporting sentence; the fragment's offsets match the source text exactly | E2E (viewer `mark.cited`), `test_offsets_are_exact`, `test_core_flow_cited_answer` |
| AC3 | **Given** a question not covered by my sources **Then** the answer is "not in your sources" and no article is invented | `test_unrelated_question_refuses`, E2E refusal test, evals `refusal_accuracy` |
| AC4 | **Given** a model sentence citing an article absent from the cited chunk **Then** that sentence is removed | `test_hallucinated_article_number_is_dropped`, `test_all_russian_case_forms_of_statya_are_checked` |
| AC5 | **Given** I'm not a member of a notebook **Then** every notebook/chunk/answer endpoint returns 404 | `test_idor_other_user_gets_404`, red-team probe |
| AC6 | **Given** a viewer share link **Then** the viewer can ask but cannot add/delete sources | `test_share_link_viewer_can_ask_but_not_edit` |
| AC7 | **Given** the free plan **Then** a 4th notebook / 51st question returns 402 | `test_free_plan_notebook_quota` |
| AC8 | **Given** a Polar `subscription.active` event **Then** the plan becomes Pro exactly once, even if the webhook is delivered twice; unsigned events are rejected | `test_polar_webhook_upgrades_plan_idempotently`, `test_polar_webhook_bad_signature` |
| AC9 | **Given** a linked Telegram chat **When** I send a question **Then** I get a cited answer in Telegram | `test_telegram_link_and_ask` |
| AC10 | **Given** a verified answer **When** I publish it **Then** a public page with citations exists, and only the author can publish | `test_publish_answer_public_page` |
| AC11 | **Given** an `adilet` source with a non-adilet host, or a private/loopback URL **Then** it is rejected (SSRF) | `test_adilet_kind_requires_adilet_host`, `test_ssrf_guard_blocks_private_hosts` |
| AC12 | **Given** Gemini fails **Then** retries with jitter, the circuit opens, and the user gets `llm_unavailable`, not a 500 | `test_retries_then_succeeds`, `test_circuit_opens_and_half_opens` |
| AC13 | **Given** a notebook with the Labour Code and an employment contract **When** I run «Проверить договор» **Then** every clause gets a verdict; clauses that break a limit are «противоречит закону» with the violating words quoted and a citation to the article; citations never point into the contract itself; clause offsets match the contract text | `test_review_flags_violations_with_cited_articles`, E2E `contract review flags violating clauses and opens the article`, evals `review_run` |
| AC14 | **Given** the judge's explanation cites a missing article or no source **Then** the clause is shown as «нормы в блокноте нет», never as a violation or as compliant | `test_hallucinated_article_downgrades_to_not_covered`, `test_verdict_without_citations_is_not_trusted` |
| AC15 | **Given** Gemini is down during a review **Then** affected clauses are asked again after a pause; those still without an answer are «не проверен», never «соответствует» | `test_llm_outage_marks_clauses_unchecked_not_ok`, `test_clause_dropped_by_a_short_outage_is_asked_again`, `test_clause_that_never_gets_an_answer_stays_unchecked` |
| AC16 | **Given** a notebook with only the contract **Then** the review is refused with «добавьте закон»; a source from another notebook → 404; a viewer can read reviews but not start one; the free plan allows 3 reviews per month | `test_review_needs_a_law_source`, `test_review_idor_and_foreign_source`, `test_viewer_can_read_but_not_start`, `test_free_plan_review_quota` |

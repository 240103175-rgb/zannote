# Eval corpus

`labor_fixture.txt` is a **synthetic, paraphrased fixture** shaped like the Labour Code of RK
(chapter/article/paragraph structure, ru). It exists so CI evals are deterministic and offline.
It is NOT the law. For the nightly live eval (`--live`), drop real texts exported from
adilet.zan.kz into `corpus/live/*.txt` and real questions into `golden_live.jsonl`.

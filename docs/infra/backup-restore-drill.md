# Backup & restore drill

**Backups:** Managed PostgreSQL takes automated daily backups (window 02:00 Almaty, 14-day
retention) plus WAL for point-in-time recovery (Terraform: `backup_window_start`,
`backup_retain_period_days`).

## Status verified on 17 Dec 2026
| Item | State | Source |
|---|---|---|
| Daily automated backup, window 02:00 Almaty | Configured | `infra/terraform/data.tf` (`backup_window_start` 20:00 UTC) |
| Retention / PITR window | 14 days | `backup_retain_period_days = 14` |
| `zannote-backups` bucket (KMS-encrypted, 30-day expiry) | Configured | `infra/terraform/data.tf` |
| Weekly logical dump (`pg_dump -Fc`) into that bucket | **Not implemented.** There is no CronJob or workflow that writes it; only the bucket exists. | `grep -r pg_dump infra .github` finds nothing |
| Latest backup id and time | **Not verified from CI.** The CI service account has only Kubernetes roles, no `managed-postgresql.viewer`. | `yc managed-postgresql cluster list-backups` must be run by the owner |
| Restore drill | **Not run.** A PITR restore creates a second Managed PostgreSQL cluster, which is billed. The project runs on free/paid-by-owner limits, and the owner has not authorised that cost. | — |

RTO and RPO have therefore **not been measured**. The design targets are RPO ≤ 5 min (WAL/PITR) and RTO ≤ 60 min (new cluster + DNS switch); these are targets, not results.

### What the owner can run (read-only, free) to fill the first row of the log
```bash
yc managed-postgresql cluster list-backups --name zannote-pg
```

## Drill procedure (run before the defense and record the results below)
1. Write a canary row: create notebook `restore-canary-<date>` on prod via the API; note the time T0.
2. Restore to a **new** cluster at T0 + 1 min (PITR):
   ```bash
   yc managed-postgresql cluster restore --backup-id <id> --time <T0+1m> \
     --name zannote-pg-restore --environment PRODUCTION --network-name zannote \
     --host zone-id=kz1-a,subnet-name=zannote-kz1-a --resource-preset s3-c2-m8 --disk-size 64 --disk-type network-ssd
   ```
3. Verify: the canary notebook exists; `SELECT count(*) FROM chunk` is within 1 % of prod; `SELECT extversion FROM pg_extension WHERE extname='vector'`; run `check_invariants.py --sql` against the restore.
4. Point the dev release at the restored cluster (`ZN_DATABASE_URL` in the dev Lockbox secret) and run the E2E suite.
5. Delete the restored cluster.

## Drill log
| Date | Who | Backup used | RTO (start → verified) | RPO (data lost) | Invariants | E2E | Notes |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

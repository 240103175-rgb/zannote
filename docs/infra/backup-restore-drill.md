# Backup & restore drill

**Backups:** Managed PostgreSQL takes automated daily backups (window 02:00 Almaty, 14-day
retention) plus WAL for point-in-time recovery (Terraform: `backup_window_start`,
`backup_retain_period_days`). A weekly logical dump (`pg_dump -Fc`) goes to the
`zannote-backups` bucket (KMS-encrypted, 30-day lifecycle), so we keep a provider-independent copy.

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

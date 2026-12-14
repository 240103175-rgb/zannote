"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText, formatDate, type Member, type ShareLink } from "@/lib/api/client";
import { ROLE_RU } from "@/lib/text";
import { Dialog } from "./Dialog";
import { Loading, Skeleton } from "./Skeleton";
import styles from "./ui.module.css";

/** Owner: create/revoke invite links, remove members. Others: see who is in the notebook. */
export function ShareDialog({ notebookId, isOwner, onClose }: { notebookId: string; isOwner: boolean; onClose: () => void }) {
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [role, setRole] = useState<"viewer" | "editor">("viewer");
  const [copied, setCopied] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = { notebook_id: notebookId };

  const load = useCallback(async () => {
    const m = await api.GET("/v1/notebooks/{notebook_id}/members", { params: { path: { notebook_id: notebookId } } });
    setMembers(m.data?.items ?? []);
    if (isOwner) {
      const l = await api.GET("/v1/notebooks/{notebook_id}/share-links", { params: { path: { notebook_id: notebookId } } });
      setLinks(l.data?.items ?? []);
    }
  }, [notebookId, isOwner]);
  useEffect(() => { void load(); }, [load]);

  async function copy(url: string) {
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(url);
    setTimeout(() => setCopied(null), 2500);
  }

  async function create() {
    setBusy(true);
    setErr(null);
    const { data, error } = await api.POST("/v1/notebooks/{notebook_id}/share-links", { params: { path }, body: { role } });
    setBusy(false);
    if (error || !data) return setErr(errorText(error));
    await copy(data.url);
    await load();
  }

  async function revoke(token: string) {
    const { error } = await api.DELETE("/v1/notebooks/{notebook_id}/share-links/{token}", { params: { path: { ...path, token } } });
    if (error) return setErr(errorText(error));
    await load();
  }

  async function remove(userId: string) {
    const { error } = await api.DELETE("/v1/notebooks/{notebook_id}/members/{user_id}", { params: { path: { ...path, user_id: userId } } });
    if (error) return setErr(errorText(error));
    await load();
  }

  return (
    <Dialog title="Доступ к блокноту" onClose={onClose}>
      {isOwner && (
        <section style={{ display: "grid", gap: 10 }}>
          <p className={styles.hint}>Создайте ссылку-приглашение и отправьте коллеге. Перейдя по ней, он войдёт или зарегистрируется и получит доступ.</p>
          <div className={styles.row}>
            <select value={role} onChange={(e) => setRole(e.target.value as "viewer" | "editor")} aria-label="Роль" style={{ width: "auto" }} data-testid="share-role">
              <option value="viewer">Читатель — только читает и задаёт вопросы</option>
              <option value="editor">Редактор — добавляет и удаляет документы</option>
            </select>
            <button type="button" className={`btn ${styles.btnSmall}`} onClick={() => void create()} disabled={busy} aria-busy={busy} data-testid="share-create">
              {busy ? "Создаём ссылку…" : "Создать и скопировать ссылку"}
            </button>
          </div>
          {links.length > 0 && (
            <table className={styles.table}>
              <thead><tr><th>Ссылка</th><th>Роль</th><th>Создана</th><th /></tr></thead>
              <tbody>
                {links.map((l) => (
                  <tr key={l.token} data-testid="share-link">
                    <td><button type="button" className={styles.linkBtn} onClick={() => void copy(l.url)} title={l.url}>
                      {copied === l.url ? "Скопировано ✓" : "…" + l.token.slice(-8) + " · копировать"}
                    </button></td>
                    <td>{ROLE_RU[l.role]}</td>
                    <td>{formatDate(l.created_at)}</td>
                    <td className={styles.num}><button type="button" className={styles.linkDanger} onClick={() => void revoke(l.token)}>Отозвать</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
      <section style={{ display: "grid", gap: 8 }}>
        <h3 style={{ fontFamily: "var(--sans)", fontSize: "1rem", margin: 0 }}>Участники{members && ` (${members.length})`}</h3>
        {!members && (
          <Loading label="Загружаем участников…" style={{ display: "grid", gap: 10 }}>
            <Skeleton w="60%" h={16} /><Skeleton w="45%" h={12} />
          </Loading>
        )}
        <table className={styles.table}>
          <tbody>
            {(members ?? []).map((m) => (
              <tr key={m.user_id} data-testid="member">
                <td><strong>{m.display_name}</strong>{m.is_you && " (вы)"}<br /><span className="muted">{m.email}</span></td>
                <td>{ROLE_RU[m.role]}</td>
                <td className={styles.num}>
                  {isOwner && m.role !== "owner" && (
                    <button type="button" className={styles.linkDanger} onClick={() => void remove(m.user_id)}>Убрать</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {err && <p className="error" role="alert">{err}</p>}
    </Dialog>
  );
}

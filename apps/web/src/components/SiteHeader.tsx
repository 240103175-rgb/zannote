import Link from "next/link";
import { Garland } from "./Garland";
import styles from "./SiteHeader.module.css";

export function SiteHeader({ right }: { right?: React.ReactNode }) {
  return (
    <header className={styles.header}>
      <div className={`wrap ${styles.row}`}>
        <Link href="/" className={styles.mark} aria-label="ZanNote, на главную">
          <svg viewBox="0 0 28 22" width="28" height="22" aria-hidden="true" className={styles.logo}>
            {/* two sheets — the contract and the law — and the wire between them */}
            <rect x="1" y="1" width="11" height="20" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <rect x="16" y="1" width="11" height="20" rx="2.5" fill="#00AFCA" />
            <path d="M8 11h11" stroke="#FFD84D" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <span>Zan<em>Note</em></span>
        </Link>
        <nav className={styles.nav}>{right}</nav>
      </div>
      <Garland />
    </header>
  );
}

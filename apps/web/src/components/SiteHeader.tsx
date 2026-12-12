import Link from "next/link";
import { Garland } from "./Garland";
import styles from "./SiteHeader.module.css";

export function SiteHeader({ right }: { right?: React.ReactNode }) {
  return (
    <header className={styles.header}>
      <div className={`wrap ${styles.row}`}>
        <Link href="/" className={styles.mark} aria-label="ZanNote, на главную">
          Zan<span>Note</span>
        </Link>
        <nav className={styles.nav}>{right}</nav>
      </div>
      <Garland />
    </header>
  );
}

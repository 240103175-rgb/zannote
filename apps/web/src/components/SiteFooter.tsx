import Link from "next/link";
import styles from "@/app/landing.module.css";

export function SiteFooter() {
  return (
    <footer className={`wrap ${styles.footer}`}>
      <div>
        <nav className={styles.footerNav} aria-label="Нижнее меню">
          <Link href="/#how">Как работает</Link>
          <Link href="/library">Библиотека законов</Link>
          <Link href="/pricing">Тарифы</Link>
          <Link href="/terms">Условия использования</Link>
          <Link href="/privacy">Конфиденциальность</Link>
          <a href="mailto:support@zannote.kz">support@zannote.kz</a>
        </nav>
        <p className="disclaimer">
          Сделано в Казахстане. ZanNote — справочный инструмент, а не юридическая консультация;
          проверяйте актуальную редакцию закона на adilet.zan.kz.
        </p>
      </div>
      <p className={styles.signoff}>Проверено ZanNote</p>
    </footer>
  );
}

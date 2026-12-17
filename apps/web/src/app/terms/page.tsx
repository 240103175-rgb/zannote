import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import doc from "../doc.module.css";
import { LegalLangNote } from "@/components/LegalLangNote";
import { canonical } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("meta.terms"), alternates: canonical("/terms") };
}

export default function Terms() {
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" lang="ru" className={`wrap ${doc.doc}`}>
        <LegalLangNote />
        <h1>Условия использования</h1>
        <p className={doc.updated}>Редакция от 13 декабря 2026 года</p>
        <h2>1. Что такое ZanNote</h2>
        <p>ZanNote — справочный сервис: он сопоставляет ваши документы с текстами законов Республики Казахстан, которые вы добавили в блокнот, и показывает, на какую норму опирается каждый вывод. ZanNote не оказывает юридических услуг и не заменяет консультацию юриста.</p>
        <h2>2. Аккаунт</h2>
        <p>Для работы нужен аккаунт. Вы отвечаете за сохранность пароля и за действия, совершённые под вашим аккаунтом. Если вы подозреваете, что пароль известен кому-то ещё, смените его и нажмите «Выйти на всех устройствах» в профиле.</p>
        <h2>3. Ваши документы</h2>
        <p>Документы, которые вы загружаете, принадлежат вам. Мы используем их только для того, чтобы отвечать на ваши вопросы и проверять договоры в вашем блокноте. Вы можете удалить документ, блокнот или весь аккаунт в любой момент.</p>
        <h2>4. Тарифы и оплата</h2>
        <ul>
          <li>Платные тарифы оплачиваются помесячно, авансом.</li>
          <li>Подписку можно отменить в разделе «Тариф и оплата». Тариф действует до конца оплаченного периода, затем аккаунт переходит на бесплатный тариф.</li>
          <li>Лимиты вопросов и проверок обнуляются 1-го числа каждого месяца.</li>
        </ul>
        <h2>5. Ограничение ответственности</h2>
        <p>Законы меняются. Перед тем как принимать решение, проверьте актуальную редакцию нормы на adilet.zan.kz. Сервис предоставляется «как есть».</p>
        <h2>6. Связь</h2>
        <p>Вопросы и претензии: <a href="mailto:support@zannote.kz">support@zannote.kz</a>.</p>
      </main>
      <SiteFooter />
    </>
  );
}

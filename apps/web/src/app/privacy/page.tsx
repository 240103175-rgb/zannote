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
  return { title: t("meta.privacy"), alternates: canonical("/privacy") };
}

export default function Privacy() {
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" lang="ru" className={`wrap ${doc.doc}`}>
        <LegalLangNote />
        <h1>Политика конфиденциальности</h1>
        <p className={doc.updated}>Редакция от 17 декабря 2026 года</p>
        <h2>Какие данные мы храним</h2>
        <ul>
          <li>Почту и имя — чтобы вы могли войти и коллеги видели, кто в блокноте.</li>
          <li>Пароль — только в виде солёного хеша scrypt. Сам пароль мы не видим и не храним.</li>
          <li>Документы, вопросы и ответы в ваших блокнотах.</li>
          <li>Первый заход на сайт: случайный номер браузера и метку ссылки, по которой вы пришли. IP-адрес с ним не сохраняем. После регистрации номер связан с аккаунтом, чтобы понимать, какие ссылки приводят людей; при удалении аккаунта связь стирается.</li>
          <li>Историю платежей: тариф, сумму, дату и последние 4 цифры карты. Полный номер карты к нам не попадает.</li>
        </ul>
        <h2>Где хранятся данные</h2>
        <p>На серверах в Казахстане, в соответствии с Законом РК «О персональных данных и их защите».</p>
        <h2>Чего мы не делаем</h2>
        <ul>
          <li>Не продаём и не передаём ваши данные рекламным сетям.</li>
          <li>Не пишем в журналы текст документов и персональные данные — только идентификаторы и время.</li>
        </ul>
        <h2>Удаление</h2>
        <p>Удалённый блокнот 30 дней лежит в корзине — его можно восстановить. Потом он стирается окончательно вместе со всеми документами, вопросами, ответами и проверками договоров.</p>
        <p>В профиле есть кнопка «Удалить аккаунт»: мы обезличиваем аккаунт, отменяем подписку, сразу удаляем сохранённые статьи с заметками и доступ к чужим блокнотам, а ваши блокноты стираем окончательно в течение часа. Это действие необратимо. Резервные копии базы хранятся 14 дней, после чего стёртые данные исчезают и из них.</p>
        <h2>Контакты</h2>
        <p><a href="mailto:support@zannote.kz">support@zannote.kz</a></p>
      </main>
      <SiteFooter />
    </>
  );
}

import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { UserMenu } from "@/components/UserMenu";
import doc from "../doc.module.css";

export const metadata: Metadata = { title: "Политика конфиденциальности — ZanNote" };

export default function Privacy() {
  return (
    <>
      <SiteHeader right={<UserMenu />} />
      <main id="main" className={`wrap ${doc.doc}`}>
        <h1>Политика конфиденциальности</h1>
        <p className={doc.updated}>Редакция от 13 декабря 2026 года</p>
        <h2>Какие данные мы храним</h2>
        <ul>
          <li>Почту и имя — чтобы вы могли войти и коллеги видели, кто в блокноте.</li>
          <li>Пароль — только в виде солёного хеша scrypt. Сам пароль мы не видим и не храним.</li>
          <li>Документы, вопросы и ответы в ваших блокнотах.</li>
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
        <p>В профиле есть кнопка «Удалить аккаунт»: мы обезличиваем аккаунт, удаляем ваши блокноты и отменяем подписку. Это действие необратимо.</p>
        <h2>Контакты</h2>
        <p><a href="mailto:support@zannote.kz">support@zannote.kz</a></p>
      </main>
      <SiteFooter />
    </>
  );
}

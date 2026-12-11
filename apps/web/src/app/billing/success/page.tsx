import Link from "next/link";

export default function Success() {
  return (
    <main className="wrap" style={{ maxWidth: 560, paddingTop: 72 }}>
      <h1>Оплата прошла</h1>
      <p>Тариф активируется в течение минуты, как только платёжная система подтвердит платёж.</p>
      <Link className="btn" href="/app">Перейти к блокнотам</Link>
    </main>
  );
}

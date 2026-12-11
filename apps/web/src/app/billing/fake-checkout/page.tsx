import Link from "next/link";

/** Shown only when ZN_POLAR_MODE=fake (local/E2E): records the fake-door click without charging. */
export default function FakeCheckout() {
  return (
    <main className="wrap" style={{ maxWidth: 560, paddingTop: 72 }}>
      <h1>Pro скоро откроется</h1>
      <p>Мы записали, что вы хотите подключить платный тариф, и напишем, когда оплата заработает.</p>
      <Link className="btn btn-quiet" href="/app">Вернуться</Link>
    </main>
  );
}

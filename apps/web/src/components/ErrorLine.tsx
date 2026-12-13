/** An error line; quota errors get an upgrade link right next to them. */
export function ErrorLine({ text, style }: { text: string | null; style?: React.CSSProperties }) {
  if (!text) return null;
  return (
    <p className="error" role="alert" style={style}>
      {text}
      {/Pro/.test(text) && <> <a href="/billing/checkout?plan=pro">Подключить Pro →</a></>}
    </p>
  );
}

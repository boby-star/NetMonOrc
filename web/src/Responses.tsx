import { SectionHeading, HelpTip, StatStrip } from "./Ui";
import { useEffect, useState } from "react";
import { loadResponses, type ResponseEvent } from "./api";

const labels: Record<string, string> = {
  queued: "Команду збережено", applied: "Правило встановлено",
  expired: "Строк правила минув", unacknowledged: "Підтвердження не отримано",
  failed: "Помилка виконання", rejected: "Відхилено локальною політикою",
};

export function Responses({ monitor }: { monitor: string }) {
  const [items, setItems] = useState<ResponseEvent[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setBusy(true); setError(""); setItems([]);
    void loadResponses(monitor, controller.signal).then((rows) => { if (active) setItems(rows); })
      .catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Історія недоступна"); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => { active = false; controller.abort(); };
  }, [monitor, refresh]);
  const [now,setNow]=useState(Date.now());
  useEffect(() => {const timer=window.setInterval(() => setNow(Date.now()),1000);return () => window.clearInterval(timer);},[]);
  const active=items.filter(item => item.status === "applied" && Date.parse(item.blockUntil) > now).length;
  return <section aria-busy={busy}>
    <SectionHeading title="Захисні реакції" meta={monitor} help="Останні 50 команд поточного монітора. Одна реакція на епізод; новий дозвіл після healthy з повним покриттям. Завершення TTL не доводить усунення причини чи доступності сервісу." />
    <StatStrip items={[
      {label:"Команди у вибірці",value:busy || error ? "—" : items.length,help:"Останні 50 записів, не глобальна статистика інсталяції."},
      {label:"Діють за TTL",value:busy || error ? "—" : active,help:"Стан applied із майбутнім строком із останнього знімка. Доступність перевіряється окремо."},
      {label:"Очікують",value:busy || error ? "—" : items.filter(item => item.status === "queued").length},
      {label:"Потребують уваги",value:busy || error ? "—" : items.filter(item => ["failed","rejected","unacknowledged"].includes(item.status)).length},
    ]} />
    <button disabled={busy} onClick={() => setRefresh((v) => v + 1)}>Оновити реакції</button>
    {busy && <p role="status">Завантаження реакцій…</p>}
    {error && <p role="alert">{error}</p>}
    {!busy && !error && items.length === 0 && <p>Команд реагування для цього монітора немає.</p>}
    {items.length > 0 && <div className="table-scroll"><table className="response-table">
      <caption>Команди Controller та підтвердження Agent</caption>
      <thead><tr><th>Час / правило</th><th>Agent / порт</th><th>Джерело</th><th>Стан</th><th>TTL <HelpTip label="Строк блокування">Зворотний відлік розраховано за строком команди й годинником браузера. Це не мережева перевірка. Після нуля оновіть знімок Controller.</HelpTip></th><th>Докази</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}>
        <td><strong>{item.ruleId}</strong><small>{new Date(item.createdAt).toLocaleString("uk-UA")}</small></td>
        <td>{item.agent}<br/><code>TCP {item.rule.port}</code></td><td><code>{item.rule.sourceCIDR}</code></td>
        <td><span className={"badge " + (item.status === "applied" ? "degraded" : ["failed","rejected"].includes(item.status) ? "down" : "unknown")}>{labels[item.status] ?? item.status}</span><small>{item.reason || "Очікується відповідь агента"}</small></td>
        <td>{item.status === "applied" && Date.parse(item.blockUntil) > now ? `${Math.ceil((Date.parse(item.blockUntil)-now)/1000)} с` : "—"}<small>До {new Date(item.blockUntil).toLocaleTimeString("uk-UA")}</small></td>
        <td><details><summary>Докази та ревізія</summary><pre>{JSON.stringify(item,null,2)}</pre></details></td>
      </tr>)}</tbody></table></div>}
  </section>;
}

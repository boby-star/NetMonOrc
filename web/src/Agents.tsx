import { SectionHeading, HelpTip, StatStrip } from "./Ui";
import { useEffect, useState } from "react";
import { agents, type AgentPage } from "./api";
const labels = {
  online: "Підключений",
  offline: "Немає підключення",
  degraded: "Очікує свіжого підтвердження",
  revoked: "Відкликаний",
};
export function Agents() {
  const [page, setPage] = useState<AgentPage | null>(null);
  const [zone, setZone] = useState("");
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [at, setAt] = useState("");
  async function update(cursor: string | null) {
    setBusy(true);
    setError("");
    try {
      setPage(await agents(zone, state, cursor));
      setAt(new Date().toLocaleString("uk-UA"));
    } catch (e) {
      setPage(null);
      setError(e instanceof Error ? e.message : "Стан агентів недоступний.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void update(null); }, []);
  return (
    <section aria-busy={busy}>
      <SectionHeading title="Агенти" help={<> Знімок фіксованого roster та чинних mTLS-сесій. Стан агента й
        доступність контрольованого сервісу оцінюються окремо. Домен відмови задає Controller; невідомий домен не підтверджує незалежність. </>} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void update(null);
        }}
      >
        <label>
          Зона
          <input
            value={zone}
            placeholder="Усі зони"
            disabled={busy}
            onChange={(e) => {
              setZone(e.target.value);
              setPage(null);
            }}
          />
        </label>
        <label>
          Підключення
          <select
            value={state}
            disabled={busy}
            onChange={(e) => {
              setState(e.target.value);
              setPage(null);
            }}
          >
            <option value="">Усі стани</option>
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy}>Оновити агентів</button>
      </form>
      {at && page && <div className="compact-meta"><span>Оновлено: {at}</span><span>Вибірка поточної сторінки</span></div>}
      {busy && <p role="status">Оновлення…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {page && (
        <>
          <StatStrip items={[
            {label:"У вибірці",value:page.items.length,help:"Лише завантажена сторінка з урахуванням фільтрів, не весь roster."},
            {label:"Підключені",value:page.items.filter(a => a.onlineState === "online").length},
            {label:"Зони",value:new Set(page.items.map(a => a.networkZone)).size},
            {label:"Призначення",value:page.items.filter(a => a.regularMonitoringAssigned === true).length},
          ]} />
          <div className="table-scroll">
            <table>
              <caption>Актуальні дані сесій на час знімка</caption>
              <thead>
                <tr>
                  <th>Агент / зона</th>
                  <th>Домен відмови</th>
                  <th>Готовність Component</th>
                  <th>Стан / heartbeat</th>
                  <th>Регулярне призначення</th>
                  <th>Активні probes / ліміт</th>
                  <th>Ревізія / сертифікат</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((a) => (
                  <tr key={a.agentId}>
                    <td>
                      {a.name}
                      <br />
                      <small>
                        {a.agentId} · {a.networkZone}
                      </small>
                      <small>{a.capabilities?.length ?? "—"} можливостей <HelpTip label={`Можливості ${a.agentId}`}>{a.capabilities?.join(", ") || "Capabilities відсутні у поточній сесії. Оголошення можливості не доводить справності runner."}</HelpTip></small>
                    </td>
                    <td>{a.failureDomain || "Невідомий"}</td>
                    <td>{a.components?.length ? a.components.map(c => <p key={c.revision}><strong>{c.componentRef}</strong><br/>{c.monitorId}: {{ready: "Готовий", unavailable: "Недоступний", disabled: "Вимкнений", unknown: "Невідомо"}[c.state]}<br/><small>{c.reason} · {c.checkedAt ? new Date(c.checkedAt).toLocaleString("uk-UA") : "Немає звіту"}</small></p>) : "Локальний prepared runner"}</td>
                    <td>
                      <span className={"badge " + (a.onlineState === "online" ? "healthy" : a.onlineState === "degraded" ? "degraded" : "unknown")}>{labels[a.onlineState]}</span>
                      <br />
                      <small>
                        {a.lastHeartbeat
                          ? new Date(a.lastHeartbeat).toLocaleString("uk-UA")
                          : "Немає поточного heartbeat"}
                      </small>
                    </td>
                    <td>{a.regularMonitoringAssigned === undefined ? "Невідомо" : a.regularMonitoringAssigned ? "Призначено" : "Не призначено"}</td>
                    <td>
                      {a.activeProbes ?? "—"} / {a.maxConcurrentProbes ?? "—"}
                    </td>
                    <td>
                      <small>
                        {a.appliedRevision ? <><code>{a.appliedRevision.slice(0, 12)}…</code> <HelpTip label={`Ревізія ${a.agentId}`}>{a.appliedRevision}</HelpTip></> : "Немає підтвердженого плану"}
                      </small>
                      <small>
                        Сертифікат до:{" "}
                        {a.certExpiresAt
                          ? new Date(a.certExpiresAt).toLocaleString("uk-UA")
                          : "—"}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {page.items.length === 0 && <p>Агентів за цим фільтром немає.</p>}
          <button
            type="button"
            disabled={busy || !page.nextCursor}
            onClick={() => void update(page.nextCursor)}
          >
            Наступна сторінка
          </button>
        </>
      )}
      <HelpTip label="Оновлення та можливості агентів">
        Оновлення виконується за запитом. Відсутні дані показані як невідомі.
        Capabilities є оголошенням агента, а не підтвердженням справності
        runner.
      </HelpTip>
    </section>
  );
}

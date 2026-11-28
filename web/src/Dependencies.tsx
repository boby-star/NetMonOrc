import { HelpTip } from "./Ui";
import { useEffect, useRef, useState } from "react";
import { dependencyPage, referenceKey, type DependencyLink } from "./dependency-view";
import { monitorDependencyContext } from "./api";
import { DependencyGraph } from "./DependencyGraph";

export function Dependencies({monitor}:{monitor?:string}) {
  const [contextRevision,setContextRevision]=useState("");
  const [links, setLinks] = useState<DependencyLink[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receivedAt, setReceivedAt] = useState("");
  const [query, setQuery] = useState("");
  const [node, setNode] = useState("");
  const [selected, setSelected] = useState("");
  const request = useRef<AbortController | null>(null);
  async function load(next: string | null = null, context=false) {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(""); setLinks([]); setCursor(null); setReceivedAt(""); setNode(""); setSelected(""); setQuery("");setContextRevision("");
    try {
      const resolved=context&&monitor?await monitorDependencyContext(monitor,controller.signal):null;
      const page=resolved?{items:resolved.items,nextCursor:null}:await dependencyPage(next,controller.signal);
      if (request.current !== controller || controller.signal.aborted) return;
      setContextRevision(resolved?.configRevision??"");setLinks(page.items); setCursor(page.nextCursor); setReceivedAt(new Date().toLocaleString("uk-UA"));
    } catch(e) {
      if (!controller.signal.aborted && request.current === controller) setError(e instanceof Error ? e.message : "Граф тимчасово недоступний. Оновіть сторінку графа.");
    } finally { if (request.current === controller) setBusy(false); }
  }
  useEffect(() => { void load(); return () => { request.current?.abort(); }; }, []);
  const nodes = [...new Set(links.flatMap(link => [referenceKey(link.from), referenceKey(link.to)]))].sort();
  const visible = links.filter(link => (!node || referenceKey(link.from) === node || referenceKey(link.to) === node)
    && [link.name, referenceKey(link.from), referenceKey(link.to), link.description, link.relation, link.strength].join(" ").toLocaleLowerCase("uk-UA").includes(query.toLocaleLowerCase("uk-UA")));
  const detail = visible.find(link => link.name === selected);
  function selectNode(key: string) { setNode(key); setSelected(""); }
  return <section aria-labelledby="dependencies-heading" aria-busy={busy}>
    <div className="section-heading"><h2 id="dependencies-heading">Залежності ресурсів</h2><HelpTip label="Напрям залежностей">Стрілка <strong>from → to</strong> означає «from залежить від to». Колір позначає тип вузла, а не здоров’я сервісу. Зв’язок не доводить причину несправності.</HelpTip></div>

    <div className="row">
      <button type="button" disabled={busy} onClick={() => void load()}>Оновити граф</button>
      {monitor&&<button type="button" disabled={busy} onClick={()=>void load(null,true)}>Контекст Monitor {monitor}</button>}
      <button type="button" disabled={busy || !cursor} onClick={() => void load(cursor)}>Наступна сторінка зв’язків</button>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    {busy && <p role="status">Завантаження зв’язків…</p>}
    {receivedAt && <>
      {contextRevision&&<p>Бажаний контекст Monitor, ревізія: <code>{contextRevision}</code>. Це не доказ стану ресурсу.</p>}
      <small>Отримано: {receivedAt}. Оновлення за запитом. На цій сторінці: {links.length} зв’язків; показано після фільтрів: {visible.length}.{cursor ? " Є наступна сторінка; це не повний граф каталогу." : ""}</small>
      <div className="row dependency-filters">
        <label>Пошук на поточній сторінці<input value={query} onChange={e => { setQuery(e.target.value); setSelected(""); }} /></label>
        <label>Зв’язки вузла<select value={node} onChange={e => selectNode(e.target.value)}><option value="">Усі вузли сторінки</option>{nodes.map(key => <option key={key} value={key}>{key}</option>)}</select></label>
        <button type="button" onClick={() => { setQuery(""); setNode(""); setSelected(""); }}>Скинути фільтри</button>
      </div>
      {visible.length > 0 ? <>
        <HelpTip label="Умовні позначення графа">Суцільна лінія — requires, пунктир — інший relation. Виберіть вузол або зв’язок мишею чи клавішами Tab та Enter.</HelpTip>
        <DependencyGraph links={visible} selectedNode={node} selectedLink={selected} onNode={selectNode} onLink={setSelected} />
        <div className="table-scroll"><table><caption>Зв’язки поточної сторінки</caption><thead><tr><th>Назва</th><th>From → To</th><th>Relation / strength</th></tr></thead>
          <tbody>{visible.map(link => <tr key={link.name}><td><button type="button" aria-pressed={selected === link.name} onClick={() => setSelected(link.name)}>{link.derived?"Неявна залежність":link.name}</button></td><td><code>{referenceKey(link.from)}</code> → <code>{referenceKey(link.to)}</code></td><td>{link.relation} / {link.strength}{link.derived&&<><br/>З Monitor.spec.dependencies</>}</td></tr>)}</tbody>
        </table></div>
      </> : <p>{links.length ? "За цими фільтрами зв’язків немає." : "У каталозі немає зв’язків на цій сторінці."}</p>}
      {detail && <div className="dependency-detail" role="region" aria-label="Деталі зв’язку"><h3>{detail.derived?"Залежність із Monitor.spec.dependencies":detail.name}</h3><p><code>{referenceKey(detail.from)}</code> → <code>{referenceKey(detail.to)}</code></p><p>Relation: {detail.relation}; strength: {detail.strength}.</p><p>{detail.description || "Опис не задано."}</p>{detail.declaredBy&&<p>Оголошено: {detail.declaredBy}. {detail.derived?"Редагуйте dependencies відповідного Monitor.":"Окремий ресурс Dependency."}</p>}</div>}
      <HelpTip label="Редагування залежностей">Явні зв’язки редагуються через Dependency; похідні — через dependencies у Monitor. Фільтри й вибір вузла стосуються лише завантаженої сторінки.</HelpTip>
    </>}
  </section>;
}

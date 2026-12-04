# Стенд 3.3: порівняння за контрольованих наслідків DoS

Це емуляція наслідків, а не генератор DoS/DDoS: без масового трафіку, експлуатації
Rapid Reset чи відкритих UDP-підсилювачів. Вплив обмежений інтерфейсом окремого
навчального контейнера. Попередній стенд БД та інсталяції NetMonOrc не змінюються.

## Що має працювати

| VPS | Компоненти |
|---|---|
| Poland 188.137.244.239 | Наявний Controller; нові Zabbix Server 7.0, web і окрема PostgreSQL |
| Germany 188.137.224.35 | Наявний Agent branch/office; Zabbix Proxy office; тестова HTTP-ціль :18090 |
| Netherlands 188.137.254.31 | Наявний Agent dc/server; Zabbix Proxy server; незалежний збирач CSV |

Потрібні Ubuntu/Debian, Docker Engine/Compose v2, Python 3, синхронізовані
годинники. Перевірте `docker compose version`, `timedatectl status`, `df -h`.
Скрипт не встановлює Docker. Не виконуйте команди створення каталогу там, де вже
лежать сторонні файли. Повторний setup зберігає власні паролі/volumes, але оновлює
свої Compose/app файли. Custom зміни робіть у вихідному комплекті.

Firewall провайдера:

- Poland TCP 10051: тільки від Germany та Netherlands; з'єднання Proxy захищені PSK.
- Germany TCP 18090: від Germany і Netherlands, зокрема hairpin-запити Agent branch.
- Zabbix web 18091: лише loopback Poland, відкривається через SSH tunnel.
- Порти попереднього стенда та Agent→Controller залишаються чинними.

У Docker published ports не покладайтеся лише на звичайний UFW. Публічний
інтерфейс host не обмежуємо. Усі нові шляхи — /srv/nmo-dos-study/; окремі Compose
projects nmo-dos-master, nmo-dos-target, nmo-dos-proxy-office/server.

## 1. Poland: отримати файли та запустити Zabbix

Із кореня чинного checkout:

```bash
git status --short
git pull --ff-only origin prototype/minimal-research
sudo bash examples/dos-comparison/setup.sh master
```

Перебудовувати master NetMonOrc або передавати його image.tar для цього стенда
не потрібно: нові контейнери використовують публічні образи. Якщо Git повідомляє
про розходження/локальні зміни, зупиніться, не використовуйте reset --hard.

```bash
sudo docker compose -p nmo-dos-master \
  --env-file /srv/nmo-dos-study/master/compose.env \
  -f /srv/nmo-dos-study/master/compose.yaml ps
curl -I http://127.0.0.1:18091/
```

Первинне створення схеми БД може тривати кілька хвилин. За проблем:

```bash
sudo docker compose -p nmo-dos-master \
  --env-file /srv/nmo-dos-study/master/compose.env \
  -f /srv/nmo-dos-study/master/compose.yaml logs --tail 60 server web
```

Передайте тільки вихідні файли (без installation credentials) на Agents.
Замініть USER_GE/USER_NL своїми SSH-користувачами. Новий каталог не має існувати:

```bash
KIT="$HOME/nmo-dos-kit-$(date +%Y%m%d-%H%M%S)"
mkdir "$KIT"
cp -a examples/dos-comparison/. "$KIT/"
scp -r "$KIT" USER_GE@188.137.224.35:/tmp/
scp -r "$KIT" USER_NL@188.137.254.31:/tmp/
basename "$KIT"
```

## 2. Germany: ціль і проксі

```bash
cd /tmp/nmo-dos-kit-TIMESTAMP
sudo apt-get update
sudo apt-get install -y iproute2 util-linux python3
sudo bash setup.sh target
sudo bash setup.sh proxy office
curl --connect-timeout 3 --max-time 4 http://188.137.224.35:18090/health
```

Очікується `available`. Proxy до реєстрації в Zabbix може писати про відсутню
конфігурацію/автентифікацію — реєстрація в кроці 4.

## 3. Netherlands: проксі

```bash
cd /tmp/nmo-dos-kit-TIMESTAMP
sudo bash setup.sh proxy server
curl --connect-timeout 3 --max-time 4 http://188.137.224.35:18090/health
```

Очікується `available`. Якщо curl не працює, не переходьте до впливів: перевірте
firewall Germany та контейнер цілі. БД на NL залишається працювати.

## 4. Робочий комп'ютер: відкрити Zabbix і зареєструвати проксі

```bash
ssh -N -L 18091:127.0.0.1:18091 USER_PL@188.137.244.239
```

Відкрийте http://127.0.0.1:18091. Початковий обліковий запис Zabbix: Admin/zabbix;
після входу встановіть власний пароль. Це нова інсталяція з окремою БД.

У Administration → Proxies створіть два **active** proxies:

| Proxy name (точно) | PSK identity |
|---|---|
| office | nmo-dos-office |
| server | nmo-dos-server |

Для кожного в Encryption → Connections from proxy оберіть **PSK**, приберіть
unencrypted. Значення identity/key отримайте на відповідному VPS:

```bash
# Germany
sudo cat /srv/nmo-dos-study/proxy-office/compose.env
# Netherlands
sudo cat /srv/nmo-dos-study/proxy-server/compose.env
```

Скопіюйте PSK_IDENTITY та PSK у відповідні поля. Ключі різні. Не публікуйте їх у
скриншотах/звіті. Дочекайтеся оновлення Last seen обох проксі. За помилки дивіться
logs через відповідний Compose project і його compose.env/compose.yaml.

## 5. Zabbix: однакові перевірки

Data collection → Hosts: створіть dos-office та dos-server, група Dos study.
Monitored by → Proxy: office/server відповідно. Agent interface і Zabbix Agent
не потрібні: використовуємо simple checks та web scenarios.

На **кожному** хості створіть:

1. Item TCP available: Type=Simple check;
   key `net.tcp.service[tcp,188.137.224.35,18090]`;
   type=Numeric unsigned; update interval=10s. Proxy timeout задано 3s.
2. Web scenario `availability`: update interval=10s; attempts=1;
   один step `health`, URL `http://188.137.224.35:18090/health`, timeout=3s,
   required status codes=200; redirects вимкніть, якщо поле доступне.

У Latest data мають бути TCP=1, `web.test.fail[availability]`=0,
`web.test.rspcode[availability,health]`=200. Зберігайте web-сценарій і назви кроків
точно: вони входять до ключів автоматично створених елементів.

Для одного загального сповіщення створіть trigger на dos-office з виразом:

```text
(nodata(/dos-office/web.test.fail[availability],30s)=0 and last(/dos-office/web.test.fail[availability])>0)
or
(nodata(/dos-server/web.test.fail[availability],30s)=0 and last(/dos-server/web.test.fail[availability])>0)
```

Name: DoS study: service unavailable from at least one zone; Severity=High;
OK event generation → Recovery expression. Вираз відновлення:

```text
nodata(/dos-office/web.test.fail[availability],30s)=0
and nodata(/dos-server/web.test.fail[availability],30s)=0
and nodata(/dos-office/net.tcp.service[tcp,188.137.224.35,18090],30s)=0
and nodata(/dos-server/net.tcp.service[tcp,188.137.224.35,18090],30s)=0
and last(/dos-office/web.test.fail[availability])=0
and last(/dos-server/web.test.fail[availability])=0
and last(/dos-office/net.tcp.service[tcp,188.137.224.35,18090])=1
and last(/dos-server/net.tcp.service[tcp,188.137.224.35,18090])=1
```

На кожному хості додайте окремий trigger неповних даних (severity Warning):

```text
nodata(/dos-office/web.test.fail[availability],30s)=1
or nodata(/dos-office/net.tcp.service[tcp,188.137.224.35,18090],30s)=1
```

Для dos-server замініть dos-office на dos-server. `nodata` має власну періодичність
обчислення: не очікуйте точного спрацювання на 30-й секунді. Типову графіку
побудуйте за response time HTTP, TCP available та failed step. Не рахуйте два
host-посилання одного cross-host trigger як два окремих інциденти.

Це узгодження критеріїв HTTP-відмови/відновлення, не тотожність усієї реалізації
NetMonOrc. Порівнюйте також сирі результати; відмінності freshness, internal errors,
поведінки непідтримуваних items і часових вікон явно записуйте у висновках.

## 6. NetMonOrc: застосувати monitor.yaml

У наявних Agents CIDR 188.137.224.35/32 уже додано для стенда 3.2. Перевірте
NMO_ALLOW_CIDRS у чинних compose.env обох установок. Обидва Agents повинні мати
працездатний Blackbox Exporter для TCP, а не лише native HTTP.

У Controller webhook allowlist має містити 192.0.2.99/32 із попереднього досліду:

```bash
sudo sed -n 's/^NMO_WEBHOOK_ALLOW_CIDRS=//p' /srv/netmonorc/master/compose.env
```

Якщо адреси немає, на Poland із checkout (зберігаючи попередні CIDR):

```bash
CURRENT=$(sudo sed -n 's/^NMO_WEBHOOK_ALLOW_CIDRS=//p' /srv/netmonorc/master/compose.env)
sudo bash install.sh master --action update \
  --webhook-allow-cidrs "${CURRENT:+$CURRENT,}192.0.2.99/32"
```

Застосуйте весь monitor.yaml через пакетний редактор: prepare → validate → plan →
apply. ID branch/dc та office/server мають збігатися з вашим roster; за інших ID
змініть manifest перед apply. Monitor `dos-comparison` повинен мати healthy,
H=1, Q=1 і повне покриття обох зон. HTTP required; TCP/HTTP weights=0.25/0.75.
Реакцій блокування тут немає. Disabled webhook — лише локальна реєстрація алерту.
Не чіпайте db-integrity-demo та його конфіг.

## 7. Записувати результати й запускати впливи

На NL у другому терміналі запустіть низькочастотний незалежний контроль:

```bash
cd /tmp/nmo-dos-kit-TIMESTAMP
python3 observe.py --seconds 900 --output "$HOME/dos-observations-$(date +%s).csv"
```

Збирач робить щонайбільше близько одного запиту за секунду (за timeout — рідше),
пише UTC, тривалість, код і результат. Це не генератор навантаження.

До впливів збережіть healthy/Latest data. На **Germany**, по одному сценарію:

```bash
# A. Затримка відповідей тільки до NL
sudo systemd-run --unit=nmo-dos-impact --collect \
  /srv/nmo-dos-study/target/impact.sh partial 60
```

```bash
# Б. Затримка на інтерфейсі цілі для обох зон
sudo systemd-run --unit=nmo-dos-impact --collect \
  /srv/nmo-dos-study/target/impact.sh network 60
```

```bash
# В. HTTP 503 за доступного TCP
sudo systemd-run --unit=nmo-dos-impact --collect \
  /srv/nmo-dos-study/target/impact.sh service 60
```

Не запускайте наступний, поки попередній не закінчився, unit не зібрано systemd і
обидві системи не повернулися до початкового стану. Перед першим впливом 60s
baseline; після кожного — мінімум 60s відновлення та підтверджений нормальний стан.
Перед повтором unit перевірте `systemctl status nmo-dos-impact --no-pager`.
Зміни знімаються при штатному завершенні/TERM; systemd-run відокремлює завдання
від SSH-сеансу. SIGKILL або аварія вузла можуть вимагати ручного normal.

```bash
sudo journalctl -u nmo-dos-impact --no-pager -n 30
# Достроково завершити поточний вплив і виконати cleanup
sudo systemctl stop nmo-dos-impact
# Після завершення unit, за потреби явно прибрати залишок власного впливу
sudo /srv/nmo-dos-study/target/impact.sh normal
```

Варіант partial працює лише якщо ціль бачить фактичну адресу NL; перевірте це
результатами обох зон та лічильниками tc. Якщо страждають обидві/жодна зона,
спочатку виправте зіставлення NAT/адрес, не називайте такий запуск успішним.

```bash
PID=$(sudo docker inspect -f '{{.State.Pid}}' nmo-dos-target)
sudo nsenter -t "$PID" -n tc -s qdisc show dev eth0
sudo nsenter -t "$PID" -n tc -s filter show dev eth0 parent 1:
```

## Очікувані результати та межі

| Режим | Очікуваний результат |
|---|---|
| normal | Обидві зони TCP=success, HTTP=200; H=Q=1 |
| partial | Проблема доступу з NL, Germany залишається доступною |
| network | Погіршення доступу з обох зон |
| service | TCP доступний; HTTP 503; за придатних результатів H=0.25, Q=1 |
| recovery | Повернення TCP/HTTP до нормальних результатів та закриття події |

У мережевих режимах розрізняйте timeout цілі та помилку виконавця: від фактичного
execution/outcome залежить придатність результату й Q. Не прирівнюйте довільну
помилку до підтвердженого down. H/Q не доводять наявність атаки.

Мінімальні метрики: час початку впливу → подія; зняття → відновлення; число
переходів; зональні стани, причини та докази. По 5 повторів трьох режимів, медіана
та діапазон. Не порівнюйте лише кольори або затримку одного запуску. Image IDs
записані у /srv/nmo-dos-study/ROLE/images.txt; mutable теги треба зафіксувати у
звіті, обидва proxies мають працювати на однаковій версії. Власної latencyMs у CEL
NetMonOrc немає: CSV надає незалежні вимірювання.

Тимчасова втрата спостерігача — необов'язковий четвертий дослід. Зупиняйте лише
відповідні Agent/Proxy, не контейнер БД; відновлюйте їх штатними командами. Тут
очікується втрата покриття, а не доказ DoS. Адаптивна діагностика цим набором
регулярних перевірок не демонструється. Не оголошуйте NetMonOrc кращим наперед:
порівняння має показати фактичні спільні результати й відмінності конфігурацій.

## Зупинка без видалення даних

`docker compose ... stop` із тим самим project/env-file/compose.yaml зупиняє
відповідну нову роль. Наявні NetMonOrc services не зачіпайте. Не застосовуйте
`down -v`, docker volume prune або видалення /srv/nmo-dos-study.

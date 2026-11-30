# Стенд 3.2: контроль цілісності запису та тимчасова ізоляція БД

Мінімальна демонстрація, не production IDS/IPS. Зміна `password_marker` у тестовій
таблиці моделює зміну атрибута привілейованого облікового запису. Це не справжній
пароль, не аудит PostgreSQL і не встановлення факту атаки. HTTP endpoint показує
сигнал, regex-extraction виділяє boolean, CEL визначає Assessment, AlertRule створює
алерт, `responses` обмежує доступ до окремого тестового порту на NL на 60 секунд.

| Сервер | Роль | ID / зона у прикладі |
|---|---|---|
| 188.137.244.239, Poland | Controller | — |
| 188.137.224.35, Germany | HTTP endpoint :18089, Agent | branch / office |
| 188.137.254.31, Netherlands | PostgreSQL :15432, Agent, host helper | dc / server |

Ідентифікатори перевірте в адмінці. Якщо ваші ID `ge`/`nl`, змініть `agentRefs` і
`blockPort.agentRef` у monitor.yaml, а шляхи установки в командах — на фактичні.
Зони також мають збігатися. Наявні Agents, TLS і Controller вже повинні працювати.
Ubuntu/Debian, rootful Docker, systemd; той самий Linux CPU architecture на всіх
трьох серверах (архів Docker image у цьому прикладі одноархітектурний).

## 1. Controller: оновлення та комплект без Git на Agents

`netmonorc/`, що містить install.sh, image.tar і tls/, — лише установчий комплект.
Чинна установка зберігає `installation.json`, `compose.env`, config/data за окремим
шляхом, типово `/srv/netmonorc/agent-ID`. Новий пакет не містить сертифікатів,
паролів, `.local` або checkout. Старий комплект і чинні дані не видаляйте.

На Controller з кореня checkout (за незакомічених змін спершу збережіть їх):

```bash
git status --short
git pull --ff-only origin prototype/minimal-research
CURRENT_WEBHOOK_CIDRS=$(sudo sed -n 's/^NMO_WEBHOOK_ALLOW_CIDRS=//p' /srv/netmonorc/master/compose.env)
sudo bash install.sh master --action update --build --source-dir "$PWD" \
  --webhook-allow-cidrs "${CURRENT_WEBHOOK_CIDRS:+$CURRENT_WEBHOOK_CIDRS,}192.0.2.99/32"

# Саме образ, який щойно зібрала ваша чинна установка, без припущення про тег.
IMAGE=$(sudo sed -n 's/^NMO_IMAGE=//p' /srv/netmonorc/master/compose.env)
test -n "$IMAGE"
BUNDLE="$HOME/nmo-db-bundle-$(date +%Y%m%d-%H%M%S)"
sudo bash examples/security-db-demo/pack.sh "$IMAGE" "$BUNDLE"
# Передаємо право читання тільки щойно створеного комплекту.
sudo chown -R "$(id -u):$(id -g)" "$BUNDLE"
```

Замініть SSH-користувачів, запам'ятайте назву нового каталогу:

```bash
scp -r "$BUNDLE" USER_NL@188.137.254.31:/tmp/
scp -r "$BUNDLE" USER_GE@188.137.224.35:/tmp/
```

Custom master install-dir/image/build CA використовуйте чинні. `pack.sh` не
збирає образ: спочатку має успішно завершитися команда update --build. За помилки
не продовжуйте пакування старого образу. Source commit та image ID записані в
комплекті; SHA256SUMS перевіряє цілісність копії, не є цифровим підписом.

## 2. NL: helper та оновлення чинного Agent

Якщо ви вже на кроці helper, почніть звідси; БД і вебсервіс повторно не створюйте.
Укажіть назву отриманого каталогу замість TIMESTAMP:

```bash
cd /tmp/nmo-db-bundle-TIMESTAMP
sudo sha256sum --check SHA256SUMS
sudo apt-get update
sudo apt-get install -y python3 nftables iproute2
sudo install -d -m 0755 /opt/netmonorc-response
sudo install -m 0755 response/helper.py /opt/netmonorc-response/helper.py
sudo install -m 0644 response/netmonorc-response.service /etc/systemd/system/
```

Якщо `/etc/netmonorc-response.env` **не існує**, створіть його:

```bash
sudo sh -c 'set -C; umask 077; cat > /etc/netmonorc-response.env' <<'ENV'
NMO_RESPONSE_PORTS=15432
NMO_RESPONSE_SOURCES=188.137.224.35/32
ENV
```

`set -C` відмовляється перезаписувати наявний файл. Для чинного helper через
`sudoedit /etc/netmonorc-response.env` додайте порт/джерело до існуючих списків
через кому, зберігаючи попередні дозволи.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now netmonorc-response
sudo systemctl restart netmonorc-response
sudo systemctl status netmonorc-response --no-pager
sudo find /srv/netmonorc -maxdepth 3 -name installation.json -print

# Підставте знайдений каталог Agent; Git на цьому сервері не потрібен.
sudo bash demo/update-agent.sh /srv/netmonorc/agent-dc nl
```

Wrapper перевіряє комплект, зчитує чинний probe allowlist, додає GE /32, завантажує
image.tar та оновлює існуючу managed installation. ID, PKI, spool і project бере
чинний installer із installation.json. Якщо вже є інший Compose overlay, скрипт
зупиниться, зберігши його: об'єднайте socket mount/environment із
response/agent.override.yaml вручну й передайте об'єднаний overlay в install.sh.
Не додавайте Agent NET_ADMIN. Helper працює на host і фільтрує трафік до DNAT.

На GE із каталогу отриманого комплекту:

```bash
sudo bash demo/update-agent.sh /srv/netmonorc/agent-branch ge
```

Дочекайтеся online обох Agents. На GE helper не потрібний.

## 3. NL: окрема тестова БД (пропустіть, якщо вже створена)

Firewall провайдера: дозволити TCP 15432 тільки від GE 188.137.224.35, а на GE
TCP 18089 — від NL і самого GE. Docker published ports можуть обходити звичайний
UFW. Не відкривайте тестову БД для всього Інтернету. Це навчальний незашифрований
канал; використовуйте лише вигадані дані, для реальної мережі потрібний TLS/VPN.

```bash
cd /tmp/nmo-db-bundle-TIMESTAMP
read -rsp 'Новий пароль адміністратора лише тестової БД: ' DEMO_PASSWORD; echo
sudo docker volume create nmo-security-demo-data
sudo docker run -d --name nmo-security-demo-db --restart unless-stopped \
  -p 188.137.254.31:15432:5432 \
  -e POSTGRES_USER=demo -e POSTGRES_DB=demo \
  -e POSTGRES_PASSWORD="$DEMO_PASSWORD" \
  -v nmo-security-demo-data:/var/lib/postgresql/data postgres:17.6
unset DEMO_PASSWORD

# Перевіряйте до відповіді accepting connections; за помилки дивіться docker logs.
sudo docker exec nmo-security-demo-db pg_isready -U demo -d demo
sudo docker exec -i nmo-security-demo-db psql -U demo -d demo \
  -v ON_ERROR_STOP=1 < demo/init.sql
# Задати окремий пароль read-only користувача (підказки psql приховують ввід).
sudo docker exec -it nmo-security-demo-db psql -U demo -d demo \
  -c '\password demo_reader'
```

Для reader виберіть пароль із >=16 літер/цифр/`_`/`-` для простого EnvironmentFile.
init.sql виконується **один раз**, не в БД Controller. Якщо таблицю вже створили за
попередніми командами, не запускайте init.sql повторно. Можна залишити попередній
app.py; для нового app.py додайте reader окремо (або збережіть попередній DB user).
SQL для додавання reader до вже наявної demo БД:

```sql
CREATE ROLE demo_reader LOGIN;
GRANT CONNECT ON DATABASE demo TO demo_reader;
GRANT USAGE ON SCHEMA public TO demo_reader;
GRANT SELECT ON users TO demo_reader;
```

Не створюйте повторно наявний контейнер/volume/таблицю і не видаляйте їх для
"виправлення" помилки імені. Порожній або неготовий PostgreSQL спершу діагностуйте.

## 4. GE: endpoint (пропустіть, якщо попередній уже працює)

```bash
cd /tmp/nmo-db-bundle-TIMESTAMP
sudo apt-get update
sudo apt-get install -y python3 python3-psycopg2
sudo install -d -m 0755 /opt/nmo-db-demo
sudo install -m 0644 demo/app.py /opt/nmo-db-demo/app.py
sudo install -m 0644 demo/nmo-db-demo.service /etc/systemd/system/
read -rsp 'Пароль demo_reader із NL: ' READER_PASSWORD; echo
```

Перевірте формат; лише після успіху створіть файл (наявний файл не перезаписується):

```bash
[[ "$READER_PASSWORD" =~ ^[A-Za-z0-9_-]{16,}$ ]] && \
printf 'PGHOST=188.137.254.31\nPGPORT=15432\nPGDATABASE=demo\nPGUSER=demo_reader\nPGPASSWORD=%s\n' "$READER_PASSWORD" | \
  sudo sh -c 'set -C; umask 077; cat > /opt/nmo-db-demo/db.env'
unset READER_PASSWORD
sudo systemctl daemon-reload
sudo systemctl enable --now nmo-db-demo
sudo systemctl restart nmo-db-demo
curl --max-time 5 http://188.137.224.35:18089/health-db
```

Очікується `db_available=true`, `alert_db=false`. Інакше перевірте service logs,
пароль, готовність БД і firewall; не переходьте до експерименту. app.py не повертає
паролі, marker або текст DB exceptions; кожен запит використовує нове з'єднання.

## 5. Адмінка: застосувати конфіг і провести експеримент

Вставте **весь demo/monitor.yaml** у пакетний редактор: підготовка → валідація →
план → apply. Третій документ — окремий disabled WebhookEndpoint для цього досліду:
алерт реєструється локально, зовнішня доставка відключена. Це усуває залежність
від наявності `default-webhook` у вашому каталозі. Існуючий webhook не змінюється.
Навіть disabled endpoint проходить URL allowlist validation: тому крок 1 додає
лише документаційну адресу 192.0.2.99/32 до чинного webhook allowlist. Endpoint
вимкнений, запитів на цю адресу немає. Мінімальний interval перевірки — 10s;
попередній приклад із 5s не проходив валідацію і тут виправлений.
Для повторного apply підготовка має заповнити чинні resourceVersion.

Виберіть `db-integrity-demo`, дочекайтеся healthy з повним покриттям office/server.
Свіжість вимагає синхронізованих годинників. З GE перевірте порт до події:

```bash
timeout 4 bash -c 'exec 3<>/dev/tcp/188.137.254.31/15432'; echo "exit=$?"
```

Очікується exit=0. На NL змініть лише навчальний marker:

```bash
date -u +%FT%TZ
sudo docker exec nmo-security-demo-db psql -U demo -d demo -v ON_ERROR_STOP=1 \
  -c "UPDATE users SET password_marker='changed-by-demo' WHERE username='admin';"
```

Очікується down/ADMIN_PASSWORD_CHANGED, critical alert і isolate-db-access/applied
для dc. З GE повторіть перевірку порту: з'єднання має не встановлюватися. На NL:

```bash
sudo nft list table inet netmonorc_response
```

Порт 15432 зовні відображено на 5432 контейнера: helper блокує host port до DNAT.
При NAT адреса джерела повинна фактично залишатися GE 188.137.224.35. Порти Agent,
SSH і БД Controller не блокуються. `applied` без незалежної мережевої перевірки
не доводить недоступності. Після ізоляції endpoint поверне alert_db=null: стан може
стати unknown, але початковий down та докази збережені у журналі реакції. Алерт
з for=0s не чекає додаткового періоду; реакція не залежить від ACK.

Відновлення на NL:

```bash
sudo docker exec nmo-security-demo-db psql -U demo -d demo -v ON_ERROR_STOP=1 \
  -c "UPDATE users SET password_marker='baseline' WHERE username='admin';"
```

Дочекайтеся 60s TTL і свіжого healthy, повторіть curl/перевірку порту з GE. TTL
закінчується в ядрі без Controller; саме повернення healthy не знімає правило
достроково. Повторна реакція дозволяється після healthy з повним покриттям.
Не використовуйте nft flush ruleset або docker compose down -v.

## Що описати в 3.2

| Параметр | Призначення |
|---|---|
| placement / requiredZones | Точки отримання сигналу та потрібне покриття |
| interval / timeout / freshness | Частота, межа запиту та придатність доказів |
| extract / pattern / as / onMissing | Regex виділяє boolean; null/відсутність не є false |
| assessment.rules / when / priority | CEL визначає unknown, down або healthy |
| AlertRule / severity / for | Критичний локальний алерт без додаткової затримки |
| responses.when | Реакція на обчислений down, за захисними умовами Controller |
| blockPort.agentRef / port / sourceCIDR | Вузол NL, тестовий порт, лише джерело GE |
| duration | Обмеження на 60 секунд, не автоматичне виправлення даних |
| WebhookEndpoint.enabled=false | Локальний дослід без зовнішньої доставки |

Збережіть healthy до події; алерт і збережені докази alert_db=true; журнал applied
з TTL; незалежну перевірку порту до/після; healthy після відновлення. Запишіть час
SQL-події, першого доказу й застосування правила. Два Agents читають один endpoint:
це дві точки спостереження, а не два незалежні джерела факту компрометації.

Для зупинки лише навчальних сервісів: на GE `sudo systemctl stop nmo-db-demo`,
на NL `sudo docker stop nmo-security-demo-db`. Дані/volume залишаються. Helper
може обслуговувати інші правила, тому не зупиняйте його без перевірки.

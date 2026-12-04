# Перевірка комплекту порівняльного стенда — 04.12.2026

[Розгортання](../../../examples/dos-comparison/README.md).

Підтверджено локально:

- Bash syntax setup.sh/impact.sh та Python compilation app.py/observe.py;
- docker compose config --quiet для master/proxy/target з тестовими env values;
- [штатна offline-валідація NetMonOrc](validation.json), roster branch/office,
  dc/server, webhook CIDR 192.0.2.99/32;
- [HTTP smoke](http-smoke.log) у справжньому non-root read-only контейнері:
  200 → 503 → 200, невідомий маршрут 404. Використано локальний кешований образ
  python:3.12.12-alpine3.22. Контейнер зупинено, чужі дані/volumes не змінено;
- параметри PSK та SQLite paths звірено з офіційним zabbix/zabbix-docker,
  branch 7.0, env_vars/.env_prx, templates/entrypoints/lib/proxy-config.sh.

Початковий прямий bind вихідного app.py з локальними правами 0600 не дав
non-root процесу прочитати файл. У перевірці створено копію з 0644, як це вже
робить setup.sh; повторний запуск пройшов. Production installer встановлює
директорії 0755 і app.py 0644.

Не виконувалося: розгортання на трьох VPS, повний запуск Zabbix/Proxy з PSK,
живе застосування impact.sh/netem та перевірка cross-host triggers у web UI.
Результатів порівняльного експерименту тут немає. Комплект визначає процедуру,
не оголошує наперед перевагу системи. Runtime image digests зберігає setup.sh.
Впливи застосовуються лише до власного окремого target network namespace;
SIGKILL/аварія можуть потребувати explicit normal. Дані попереднього стенду
та встановлений NetMonOrc не очищаються.

# Перевірка файлів стенду DB integrity — 30.11.2026

[Інструкція й файли](../../../examples/security-db-demo/README.md).
Базовий коміт до додавання стенду: 7e314e7.

Підтверджено локально:

- `bash -n` для pack.sh/update-agent.sh та Python compilation app.py;
- [валідація всіх трьох YAML-ресурсів](validation.json) штатним CLI із roster
  branch=office,dc=server та явним webhook allowlist 192.0.2.99/32;
- [справжня PostgreSQL 17.6 та HTTP endpoint](verification.log): baseline,
  changed marker, recovery, unavailable DB, 404 і заборона UPDATE для reader;
- pack.sh упакував локальний Docker image в окремий /tmp комплект; усі 14
  файлів пройшли sha256sum --check --strict. У комплекті немає TLS/installation
  config/checkout, образ є локальним build artifact і в Git не додається.

Тестова БД працювала лише на випадковому loopback host port, із tmpfs data.
Власний тестовий контейнер зупинено; існуючі дані й Docker volumes не видалялися.
Облікові дані генерувалися для тесту та в артефакти не записувалися.

Це **не підтвердження розгортання на трьох віддалених серверах**, не новий
наскрізний firewall/mTLS експеримент і не перевірка оновлення production Agent.
Штатний helper/installer цим комітом не змінюються. Попередня перевірка механізму
блокування: [port-response](../port-response-2026-11-28/README.md).
Після встановлення потрібно перевірити roster, coverage, local helper capability,
збережені докази down, alert, applied та незалежне з'єднання з GE до NL:15432.

Виправлення порівняно з попередніми командами чату: interval=10s (5s відхиляється),
окремий disabled WebhookEndpoint і allowlist для його URL, читання image tag із
чинної master installation, оновлення Agents із комплекту без Git. Для БД додано
необов'язковий для старої інсталяції, але рекомендований read-only demo_reader.

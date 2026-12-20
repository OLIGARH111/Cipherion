# Перенос с Render на VPS

Файлы: `deploy/docker-compose.yml` (приложение + Caddy с автоматическим HTTPS), `deploy/Caddyfile`, `deploy/.env.example`, `deploy/backup.sh`.

## 0. Сначала выясните, где данные
В Render → Environment проверьте, заданы ли `TURSO_DATABASE_URL` и `TURSO_AUTH_TOKEN`.
- Заданы и `MEDIA_STORAGE_MODE=database` или `durable` (S3): данные вне Render, переносить нечего. Достаточно скопировать env на VPS (шаги 1–5).
- Не заданы: данные лежат в SQLite на диске Render (`/app/data`). Не делайте redeploy до копии. Снимите бэкап по `MIGRATION.md` (`scripts/backup.js`), через Render Shell или SSH, и распакуйте в `deploy/data` на VPS.

## 1. VPS
Ubuntu 24.04, 1 vCPU / 2 ГБ RAM достаточно. Установите Docker и compose plugin. Откройте порты 22, 80, 443 (и UDP-диапазон для SFU, если нужен).

## 2. DNS
Снизить TTL записи домена до 300 с заранее. Пока не переключайте A-запись.

## 3. Код и env
```bash
git clone https://github.com/OLIGARH111/Cipherion && cd Cipherion/deploy
cp .env.example .env   # вставьте все переменные из Render
chmod 600 .env
```

## 4. Запуск и проверка до переключения
```bash
docker compose up -d --build
curl -k --resolve chat.example.com:443:127.0.0.1 https://chat.example.com/health
```
Caddy получит сертификат только после переключения DNS; для предварительной проверки используйте `curl http://127.0.0.1:3000/health` через `docker compose exec`.

## 5. Cutover
1. Остановить запись на Render (suspend сервис) только после того, как VPS проверен. Один писатель одновременно.
2. Для локальной SQLite: финальная копия данных, перенос в `deploy/data`, перезапуск.
3. Переключить A/AAAA на IP VPS. Проверить вход, сообщения, загрузку файла, push, звонок.
4. Держать Render в suspend 3–7 дней как откат, затем удалить.

## 6. После
- `crontab -e`: `0 3 * * * /path/Cipherion/deploy/backup.sh` (нужно только для локальной SQLite).
- Автообновление: `git pull && docker compose up -d --build` (замена `autoDeploy`); при желании добавить GitHub Actions по SSH.
- Звонки: на VPS есть входящий UDP, поэтому SFU работает напрямую (`SFU_PUBLIC_IP`, `SFU_PORT_MIN/MAX`); TURN по-прежнему нужен для мобильных сетей.
- `PUBLIC_ORIGIN` и `ANDROID_*`/TWA: если домен меняется, обновить assetlinks и клиентские приложения.

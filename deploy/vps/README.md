# Перенос Cipherion с Render на VPS — рабочий план

Всё ниже выполняется на VPS (`195.19.170.239`) под пользователем `cipherion`, если не сказано `sudo`.
Ни один шаг до раздела «Переключение» не трогает Render и не пишет в рабочую базу Turso.

## 0. Вывод по 28 «локальным» медиафайлам

По коду (`server/storage.js`, `Dockerfile`, история git):

* Значения `provider` в `media_objects`: `db` (байты в таблице `media_chunks` Turso), `local` (файл на диске сервера), `s3`.
* На Render `MEDIA_STORAGE_MODE` не задан в панели, потому что он задан **в Dockerfile**: `ENV MEDIA_STORAGE_MODE=database`
  (с релиза a5cc84f, 2026-11-04). До этого Dockerfile ставил `temporary` — файлы писались на эфемерный диск Render.
* Бесплатный Render не имеет постоянного диска: диск очищается при каждом деплое, рестарте и засыпании сервиса.
  После 2026-11-04 было ещё много автодеплоев (PR #64–#68).

**Значит, 28 объектов `local`, скорее всего, созданы до 2026-11-04, и их байтов на Render уже нет.**
Фото, которые открываются на сайте, — это объекты `db`, они уже в Turso и переносить их не нужно:
VPS прочитает их из той же базы. Переносить с Render, вероятно, нечего.

Подтвердить без риска (только чтение, без вывода содержимого и секретов):

```bash
cd ~/Cipherion && git pull
node --env-file=.env scripts/media-audit.js
```

Смотрим `local.createdAfterDatabaseRelease`:
* `0` — все 28 файлов загружены в режиме temporary и потеряны при прошлых деплоях. Переносить нечего.
* `> 0` — такие файлы могли выжить. Тогда пробник (шаг ниже) покажет, есть ли байты на Render.

Необязательный пробник: запрашивает у Render по 1 байту каждого файла и смотрит только код ответа.
Нужна cookie сессии своего аккаунта (DevTools → Application → Cookies на сайте). Вводится скрыто, в историю не попадает:

```bash
read -rs -p 'Cookie (name=value): ' PROBE_COOKIE; echo; export PROBE_COOKIE
PROBE_ORIGIN=https://cipherion-messenger.onrender.com node --env-file=.env scripts/media-audit.js --probe
unset PROBE_COOKIE
```

`404` — байтов нет; `206` — есть (тогда сообщите, сделаем перенос с проверкой SHA-256 по `media_objects.checksum`);
`403` — ваш аккаунт не имеет доступа к этому файлу (это чужие личные медиа; без деплоя Render их не достать,
а деплой их как раз уничтожит).

Также в отчёте: `databaseObjectsIncomplete` должно быть `0` (все объекты в базе целые).

## 1. Резервная копия Turso (до любых запусков)

```bash
curl -sSfL https://get.tur.so/install.sh | bash      # Turso CLI, ставится в ~/.turso
~/.turso/turso auth login --headless                 # вход по ссылке в браузере
~/.turso/turso db list
mkdir -p ~/backups && chmod 700 ~/backups
~/.turso/turso db shell cipherion .dump | gzip > ~/backups/turso-$(date +%F-%H%M).sql.gz
chmod 600 ~/backups/*.sql.gz && ls -lh ~/backups
```

Проверка копии (восстановление в локальный файл, не в Turso):

```bash
zcat ~/backups/turso-*.sql.gz | sqlite3 /tmp/restore-check.db && \
sqlite3 /tmp/restore-check.db "SELECT COUNT(*) FROM users; SELECT provider,COUNT(*) FROM media_objects GROUP BY 1;" && rm /tmp/restore-check.db
```

(Если `sqlite3` нет: `sudo apt install -y sqlite3`.) Число пользователей должно совпасть с 46+.
Скачайте копию к себе: `scp cipherion@195.19.170.239:~/backups/turso-*.sql.gz .` — бэкап только на этом же VPS не бэкап.

## 2. Проверка окружения

```bash
bash ~/Cipherion/deploy/vps/check-env.sh
```

Скрипт показывает только `OK/MISSING`, значения не выводит. Обязательно задать `PUBLIC_ORIGIN=https://<новый домен>`
и `VAPID_SUBJECT` (иначе по умолчанию подставится адрес Render). VAPID-ключи должны быть **те же**, что на Render,
иначе существующие push-подписки перестанут работать. `RENDER=` в `.env` быть не должно.

## 3. Пробный запуск — НЕ на рабочей базе

Render и VPS не должны одновременно работать с рабочей базой: оба будут слать push, крутить фоновые задачи,
а пользователи на разных серверах не увидят сообщения друг друга в реальном времени.
Для теста делаем копию базы в Turso:

```bash
~/.turso/turso db create cipherion-vps-test --from-db cipherion
~/.turso/turso db show cipherion-vps-test --url
~/.turso/turso db tokens create cipherion-vps-test
cp ~/Cipherion/.env ~/Cipherion/.env.test && chmod 600 ~/Cipherion/.env.test
nano ~/Cipherion/.env.test      # заменить TURSO_DATABASE_URL/TURSO_AUTH_TOKEN на тестовые; VAPID_* удалить на время теста
cd ~/Cipherion && NODE_ENV=production MEDIA_STORAGE_MODE=database node --env-file=.env.test server/index.js
# во втором окне SSH:
curl -s http://127.0.0.1:3000/health
```

Проверяем вход, переписки, открытие старых фото через SSH-туннель: `ssh -L 3000:127.0.0.1:3000 cipherion@195.19.170.239`
и браузер на `http://localhost:3000`. После теста: `~/.turso/turso db destroy cipherion-vps-test` и `rm ~/Cipherion/.env.test`
(копия содержит данные пользователей).

## 4. Система: swap, firewall, systemd, nginx, SSL

```bash
# swap 1 ГБ (RAM всего 1 ГБ, ffmpeg сжимает видео)
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf && sudo sysctl --system

# firewall — СНАЧАЛА разрешаем SSH, иначе отрежем себе доступ
sudo apt install -y ufw nginx certbot python3-certbot-nginx fail2ban
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable && sudo ufw status
# порт 3000 наружу не открываем: приложение слушает 127.0.0.1

# systemd
readlink -f "$(which node)"      # проверить путь; поправить ExecStart в юните, если отличается
sudo cp ~/Cipherion/deploy/vps/cipherion.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable cipherion   # пока НЕ start — см. «Переключение»

# nginx
sudo cp ~/Cipherion/deploy/vps/nginx-cipherion.conf /etc/nginx/sites-available/cipherion
sudo sed -i 's/CIPHERION_DOMAIN/<домен>/' /etc/nginx/sites-available/cipherion
sudo ln -s /etc/nginx/sites-available/cipherion /etc/nginx/sites-enabled/ && sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
# после того как DNS домена указывает на 195.19.170.239:
sudo certbot --nginx -d <домен> --redirect -m <email> --agree-tos
```

Обрывы SSH: в `~/.ssh/config` на своём компьютере добавьте `ServerAliveInterval 30`, длинные операции
запускайте в `tmux` (`sudo apt install -y tmux`, `tmux new -s work`, вернуться — `tmux attach -t work`).

Мониторинг: `systemctl status cipherion`, `journalctl -u cipherion -f`, `free -h`, `df -h`.
Плюс бесплатная внешняя проверка `/health` (UptimeRobot и т.п.).

Звонки: SFU групповых звонков требует UDP. Если включаете (`SFU_PUBLIC_IP=195.19.170.239`, `SFU_PORT_MIN/MAX`),
откройте этот диапазон: `sudo ufw allow 40000:40100/udp`. На 1 ГБ RAM лучше начать без SFU, на внешнем TURN.

## 5. Переключение — главный риск: адрес приложения

В коде адрес `https://cipherion-messenger.onrender.com` зашит в Android-приложения (`android/`, `android-twa/`),
`public/index.html`, `robots.txt`, `push-config.js`. Кроме того, **ключи сквозного шифрования хранятся в браузере
отдельно для каждого адреса**: на новом домене веб/PWA-пользователь войдёт в аккаунт, но старые зашифрованные
сообщения прочитает только через «Устройства → Перенос истории» со старого устройства.

Поэтому предлагаемый порядок (требует вашего решения перед выполнением):

1. Купить/выбрать домен, направить на VPS, выпустить SSL.
2. Подготовить ветку: в Render-сервис вместо приложения ставится лёгкий прокси, который пересылает все запросы
   на VPS. Старый адрес продолжает работать, cookies и ключи шифрования у пользователей сохраняются,
   приложения не надо обновлять сразу. (Код прокси подготовлю по вашей команде.)
3. Окно переключения (5–10 минут): Render → **Suspend** (это обратимо, ничего не удаляет) →
   `sudo systemctl start cipherion` на VPS → проверка `/health` и входа → деплой прокси на Render → Resume.
4. Выпустить новые версии Android/Windows с новым доменом, в приложении предложить «Перенос истории».
5. Через несколько недель, когда трафик через старый адрес затихнет, — отключить Render.

**Откат:** `sudo systemctl stop cipherion` на VPS → в Render вернуть прежний коммит приложения (Manual Deploy) → Resume.
База одна и та же, медиа в ней же, поэтому откат не теряет данных, созданных на VPS.

## 6. Сайт юриста (после Cipherion)

```bash
sudo mkdir -p /var/www/centrpravamironova.ru && sudo chown $USER: /var/www/centrpravamironova.ru
# файлы с хостинга SpaceWeb: через их файловый менеджер архивом или по SFTP/FTP, затем распаковать сюда
```

Если сайт на PHP (формы, CMS) — понадобится `php-fpm` (+ MySQL, если CMS). На 1 ГБ RAM это ощутимо:
сначала посмотрим, что за сайт. Отдельный `server {}` в `/etc/nginx/sites-available/centrpravamironova.ru`,
отдельный сертификат certbot. **Почту домена не трогаем:** при смене DNS менять только A-записи `@` и `www`,
MX/SPF/DKIM оставить как есть.

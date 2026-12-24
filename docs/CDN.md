# Cloudflare перед Render: меньше трафика сервера

Лимит трафика Render считает всё, что отдаёт сервер. Кеширующий прокси (CDN) сам отдаёт
одинаковые для всех файлы — скрипты, стили, иконки, стикеры, картинки лендинга — и сервер
отдаёт их только один раз на каждую версию, а не каждому посетителю. Бесплатного тарифа
Cloudflare для этого достаточно.

Личные данные через CDN не кешируются: фото, видео, голосовые и все ответы `/api/` помечены
сервером `private` или `no-store`, и Cloudflare их только пропускает.

## Что нужно

- **Свой домен** (например, `cipherion.ru`). Адрес `*.onrender.com` через Cloudflare
  проксировать нельзя.
- Аккаунт Cloudflare (бесплатный).

## Шаги

1. Cloudflare → **Add a site** → ваш домен → тариф Free. Cloudflare покажет два NS-сервера.
2. У регистратора домена замените NS-серверы на эти два. Подождите, пока Cloudflare напишет,
   что сайт активен (от нескольких минут до суток).
3. Render → сервис → **Settings → Custom Domains** → добавьте домен (например, `app.cipherion.ru`).
   Render покажет, какую CNAME-запись создать.
4. Cloudflare → **DNS** → создайте эту CNAME-запись на `cipherion-messenger.onrender.com`,
   облако **оранжевое (Proxied)**.
5. Cloudflare → **SSL/TLS** → режим **Full (strict)**.
6. Render → **Environment**: поменяйте `PUBLIC_ORIGIN` на новый адрес
   (`https://app.cipherion.ru`). `TRUST_PROXY=1` и `COOKIE_SECURE=1` оставьте.
7. Cloudflare → **Caching → Configuration**: Browser Cache TTL — **Respect Existing Headers**.
   Больше ничего настраивать не нужно: правила кеша сервер задаёт сам (см. ниже).
   Не включайте «Cache Everything» для всего сайта — это закешировало бы личные ответы API.
8. Cloudflare → **Speed → Optimization**: Rocket Loader **выключить** (он ломает
   модульные скрипты и CSP). Brotli уже делает сам сервер.

## Как сервер помечает файлы (для проверки)

| Что | Cache-Control | В CDN |
| --- | --- | --- |
| `/v/<версия>/boot.js`, `auth.js`, `bundle.js`, `bundle.css` и другие файлы под `/v/` | `public, max-age=31536000, immutable` | хранится, пока не выйдет новая версия |
| `/brand/icon-*-<хеш>.png/webp` | `public, max-age=31536000, immutable` | да |
| `/stickers-v*/…`, `/landing/*.webp/jpg` | `public, max-age=604800` | да, неделю |
| Страница `/`, прочие файлы `public/` | `no-cache` + ETag | перепроверяется, ответ 304 крошечный |
| `/api/media/…`, `/api/stickers/…/file` | `private, …` | нет, только у пользователя |
| Остальные `/api/…`, поток `/api/events` | `no-store` / `no-cache` | нет |

Поток событий (`/api/events`) через Cloudflare работает: сервер шлёт пустую строку каждые
20 секунд, а Cloudflare обрывает соединение только после 100 секунд тишины.

## Проверка

```
curl -sI https://app.cipherion.ru/ | grep -i cf-ray        # запрос прошёл через Cloudflare
curl -sI https://app.cipherion.ru/v/<версия>/bundle.js | grep -i cf-cache-status
```

Второй запрос к `bundle.js` должен показать `cf-cache-status: HIT`. Версию видно в адресе
`bundle.js` в коде страницы.

## Ограничение

Лимиты частоты (`rate`) сервер считает по адресу соединения, а не по заголовкам прокси, поэтому
за Cloudflare многие пользователи могут попасть под один адрес. Если после включения Cloudflare
пользователи станут упираться в лимиты
(например, входа), это нужно будет доработать отдельно: брать адрес из заголовка
`CF-Connecting-IP`.

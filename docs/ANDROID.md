# Cipherion для Android (APK)

Проект в папке `android-twa/` (нативный клиент — в `android/`, см. docs/ANDROID-NATIVE.md) — нативное Android-приложение Cipherion на основе **Trusted Web Activity**.
Интерфейс приложения — тот же клиент Cipherion, но запускается он движком Chrome внутри собственного
приложения: без адресной строки, со своей иконкой, заставкой и уведомлениями.

## Почему так, а не отдельный клиент на Kotlin

Клиент Cipherion — около 1 МБ кода (E2E, звонки, истории, стикеры, мини-приложения). Переписать его
нативно — отдельный большой проект, и две реализации быстро разойдутся. TWA даёт ту же скорость, что у
установленного PWA в Chrome, и всё, что у него уже есть:

- мгновенный запуск из кэша service worker, работа офлайн и очередь отправки;
- Web Push — уведомления приходят при закрытом приложении и показываются **от имени Cipherion**
  (служба `DelegationService`), на Android 13+ разрешение спрашивается системным диалогом;
- звонки WebRTC, камера, микрофон, демонстрация экрана — через Chrome;
- ссылки `https://<сервер>/…` (приглашения, каналы, звонки) открываются сразу в приложении;
- «Поделиться» из любого приложения: текст или ссылка → выбор чата → текст ждёт в поле ввода;
- тёмная заставка без белой вспышки, адаптивная и монохромная иконка (Android 13+);
- обновления интерфейса приходят с сервера — переустанавливать APK не нужно.

Если на телефоне нет Chrome-совместимого браузера, приложение открывается во встроенном WebView
(без push и звонков). Размер APK — около 1–2 МБ.

## Сборка

APK собирает GitHub Actions (`.github/workflows/android-twa.yml`) при изменениях в `android-twa/`, по тегу
`android-twa-v*` (APK прикладывается к релизу) или вручную: **Actions → Android APK (TWA) → Run workflow**
(можно указать другой сервер). Готовый файл — в артефакте `Cipherion-twa-apk`, отпечаток сертификата —
в сводке сборки.

Сервер по умолчанию — `cipherion.ru`. Другой: переменная репозитория
`CIPHERION_HOST` или параметр `-PcipherionHost=chat.example.com`.

Локально (нужны Android SDK и JDK 17):

```sh
cd android-twa
./gradlew assembleRelease -PcipherionHost=chat.example.com
```

## Ключ подписи (обязательно для релиза)

Android обновляет приложение только APK с той же подписью, а полноэкранный режим без адресной строки
включается, только если сервер подтверждает отпечаток ключа. Создайте ключ один раз и храните его копию:

```sh
keytool -genkeypair -v -keystore cipherion.jks -alias cipherion -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 cipherion.jks   # значение для секрета ANDROID_KEYSTORE_BASE64
```

Секреты репозитория (Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (если отличается).
Без них сборка подписывается временным отладочным ключом — годится только для проверки.

Локально вместо секретов можно положить `android-twa/keystore.properties` (в git не попадает):

```properties
storeFile=/путь/к/cipherion.jks
storePassword=…
keyAlias=cipherion
keyPassword=…
```

## Настройка сервера

| Переменная | Что делает |
| --- | --- |
| `ANDROID_CERT_SHA256` | Отпечаток SHA-256 ключа подписи (из сводки сборки или `keytool -list -v`). Можно несколько через запятую — например, ключ загрузки и ключ Google Play. Сервер отдаёт `/.well-known/assetlinks.json`. |
| `ANDROID_PACKAGE` | Имя пакета, если меняли `applicationId` (по умолчанию `com.cipherion.messenger`). |
| `ANDROID_APK_URL` | Ссылка на APK (https). Тогда `/android` ведёт на скачивание. |

Проверка: `https://cipherion.ru/.well-known/assetlinks.json` должен вернуть JSON с отпечатком. Если отпечаток
не совпадает, приложение работает, но сверху видна полоска с адресом сайта. Digital Asset Links
проверяются именно на том хосте, который зашит в APK (`cipherion.ru`).

## Установка

Скачайте APK на телефон, откройте и разрешите установку из этого источника. Для Google Play соберите
`./gradlew bundleRelease` (файл `.aab`) и добавьте в `ANDROID_CERT_SHA256` отпечаток ключа подписи
приложения из Play Console.

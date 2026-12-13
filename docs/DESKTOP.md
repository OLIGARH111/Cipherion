# Cipherion для Windows

Настоящее приложение, без браузера внутри: Kotlin + Compose Multiplatform (Desktop). Экраны, работа с сервером и
шифрование — общий код с Android-версией (`android/`), интерфейс рисуется самим приложением через Skia.
На широком окне раскладка как у сайта на компьютере: колонка разделов слева, список чатов и переписка рядом.

## Устройство

- `desktop/src/main/kotlin/io/cipherion/app` — код из Android-версии (экраны `ui/`, данные `data/`, шифрование `crypto/`).
- `desktop/src/main/kotlin/android`, `androidx/...` — тонкие замены Android API для компьютера: настройки в JSON-файлах,
  картинки через Skia, выбор файлов через окно Windows, Esc вместо кнопки «Назад».
- `desktop/src/main/kotlin/io/cipherion/desktop/Main.kt` — окно, трей, уведомления, счётчик непрочитанных на значке,
  одна копия приложения.
- Данные: `%APPDATA%\Cipherion`. Ключ устройства защищён Windows DPAPI.

## Сборка

```
cd desktop
./gradlew run                       # запуск на этой системе (-Dcipherion.origin=http://localhost:3000 — свой сервер)
./gradlew test
WIN_JDK=/путь/к/jdk-21-windows packaging/windows/build-windows.sh   # установщик для Windows
```

Установщик (`build/windows/Cipherion-Setup-<версия>.exe`) содержит урезанную Java (~50 МБ) и приложение,
ставится в `%LOCALAPPDATA%\Programs\Cipherion` без прав администратора. Ключи: `/S` — тихо, `/RUN` — запустить после.

## Обновления

Приложение проверяет релизы GitHub с тегом `desktop-v<версия>` при запуске и раз в несколько часов. Если версия новее,
показывает окно с изменениями, скачивает `.exe`, сверяет SHA-256 и ставит его тихо (`/S /RUN`).

Выпустить версию: поднять `cipherionVersion` в `desktop/gradle.properties`, обновить `desktop/RELEASE_NOTES.md`,
поставить тег `desktop-v<версия>` и отправить его — workflow `Desktop (Windows)` соберёт установщик и создаст релиз.

## Пока не поддерживается

Звонки с компьютера (видна история и приходит уведомление о входящем), запись кружков и съёмка камерой,
ключи доступа (passkeys). Видео и голосовые открываются в системном проигрывателе, мини-приложения — в браузере.

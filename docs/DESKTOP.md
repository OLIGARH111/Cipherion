# Cipherion для Windows

Папка `desktop/` — нативное приложение на Kotlin и Compose Desktop. Исходники раньше жили в ветке
`claude/vigilant-knuth-w1p0bk` и не были в `main`; эта сборка ходит на тот же сервер, что сайт и Android.

Сервер по умолчанию — `https://cipherion.ru`. Другой: `-PcipherionOrigin=https://chat.example.com`
или переменная репозитория `CIPHERION_ORIGIN`.

Установщик собирает GitHub Actions (`.github/workflows/desktop.yml`) или локально на Linux:

```sh
# нужны JDK 21, mingw-w64, nsis, imagemagick и Windows JDK 21 в WIN_JDK
cd desktop
./gradlew test
WIN_JDK=/path/to/windows-jdk-21 GRADLE=./gradlew packaging/windows/build-windows.sh
```

Готовый файл — `desktop/build/windows/Cipherion-Setup-<версия>.exe`. Тег релиза: `desktop-v<версия>`.

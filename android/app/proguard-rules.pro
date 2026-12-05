-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# WebRTC: нативная библиотека находит классы и методы через JNI по именам — их нельзя переименовывать или удалять.
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**

# Credential Manager (ключи доступа): поставщик Google Play Services загружается по имени класса.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }

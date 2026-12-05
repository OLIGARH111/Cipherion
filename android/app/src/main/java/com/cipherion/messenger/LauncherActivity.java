package com.cipherion.messenger;

import android.content.Intent;
import android.net.Uri;
import android.text.TextUtils;

/**
 * Открывает Cipherion в Trusted Web Activity: тот же движок Chrome, что и у установленного PWA,
 * поэтому работают push, звонки WebRTC, service worker и мгновенный запуск из кэша.
 */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    private static final int MAX_SHARED_TEXT = 4096;

    @Override
    protected Uri getLaunchingUrl() {
        Uri base = super.getLaunchingUrl();
        Intent intent = getIntent();
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return base;

        StringBuilder text = new StringBuilder();
        CharSequence subject = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
        CharSequence body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (!TextUtils.isEmpty(subject) && (body == null || !body.toString().contains(subject))) text.append(subject);
        if (!TextUtils.isEmpty(body)) {
            if (text.length() > 0) text.append('\n');
            text.append(body);
        }
        if (text.length() == 0) return base;
        String shared = text.length() > MAX_SHARED_TEXT ? text.substring(0, MAX_SHARED_TEXT) : text.toString();
        // Клиент читает #share-text=… и предлагает выбрать чат; текст ждёт в поле ввода.
        return Uri.parse(getString(R.string.launchUrl)).buildUpon()
                .encodedFragment("share-text=" + Uri.encode(shared))
                .build();
    }
}

/* Cipherion.exe: запускает приложение встроенной Java (runtime\bin\javaw.exe) без окна консоли. */
#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#endif
#define _UNICODE
#include <windows.h>
#include <wchar.h>

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, PWSTR args, int show) {
    wchar_t dir[MAX_PATH], java[MAX_PATH + 64], cmd[32768];
    GetModuleFileNameW(NULL, dir, MAX_PATH);
    wchar_t *slash = wcsrchr(dir, L'\\');
    if (slash) *slash = 0;
    swprintf(java, MAX_PATH + 64, L"%ls\\runtime\\bin\\javaw.exe", dir);
    swprintf(cmd, 32768,
        L"\"%ls\" -Xss2m -Xmx512m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xshare:auto -Dfile.encoding=UTF-8 -Dsun.java2d.d3d=false"
        L" -Dcipherion.exe=\"%ls\\Cipherion.exe\" -cp \"%ls\\app\\*\" io.cipherion.desktop.MainKt %ls",
        java, dir, dir, args ? args : L"");
    STARTUPINFOW si; PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof si); si.cb = sizeof si;
    ZeroMemory(&pi, sizeof pi);
    if (!CreateProcessW(java, cmd, NULL, NULL, FALSE, 0, NULL, dir, &si, &pi)) {
        MessageBoxW(NULL, L"Не удалось запустить Cipherion: повреждены файлы программы. Переустановите приложение.", L"Cipherion", MB_ICONERROR);
        return 1;
    }
    CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
    return 0;
}

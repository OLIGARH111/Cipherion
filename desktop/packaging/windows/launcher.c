/* Cipherion.exe: запускает приложение во встроенной Java прямо в своём процессе (через jvm.dll).
   Окно принадлежит Cipherion.exe, поэтому Windows считает его тем же приложением, что и ярлык:
   закреплённый на панели задач значок становится активным, а не появляется вторая кнопка. */
#ifndef UNICODE
#define UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <wchar.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <jni.h>

typedef jint (JNICALL *CreateJavaVM_t)(JavaVM **, void **, void *);

static wchar_t dir[MAX_PATH];
static int g_argc;
static wchar_t **g_argv;

static void fail(const wchar_t *what) {
    wchar_t msg[1024];
    swprintf(msg, 1024, L"Не удалось запустить Cipherion: %ls.\nПереустановите приложение.", what);
    MessageBoxW(NULL, msg, L"Cipherion", MB_ICONERROR);
}

static char *utf8(const wchar_t *w) {
    int n = WideCharToMultiByte(CP_UTF8, 0, w, -1, NULL, 0, NULL, NULL);
    char *s = malloc(n);
    WideCharToMultiByte(CP_UTF8, 0, w, -1, s, n, NULL, NULL);
    return s;
}

/* -Djava.class.path=<все jar из app\> (маску app\* понимает только java.exe, а не jvm.dll). */
static char *classpath(void) {
    size_t cap = 1 << 16, len = 0;
    wchar_t *cp = malloc(cap * sizeof(wchar_t));
    len = swprintf(cp, cap, L"-Djava.class.path=");
    wchar_t pattern[MAX_PATH];
    swprintf(pattern, MAX_PATH, L"%ls\\app\\*.jar", dir);
    WIN32_FIND_DATAW fd;
    HANDLE h = FindFirstFileW(pattern, &fd);
    if (h != INVALID_HANDLE_VALUE) {
        do {
            size_t need = len + wcslen(dir) + wcslen(fd.cFileName) + 16;
            if (need >= cap) { cap = need * 2; cp = realloc(cp, cap * sizeof(wchar_t)); }
            len += swprintf(cp + len, cap - len, L"%ls%ls\\app\\%ls", len > 18 ? L";" : L"", dir, fd.cFileName);
        } while (FindNextFileW(h, &fd));
        FindClose(h);
    }
    char *r = utf8(cp);
    free(cp);
    return r;
}

static DWORD WINAPI run(LPVOID unused) {
    wchar_t path[MAX_PATH];
    swprintf(path, MAX_PATH, L"%ls\\runtime\\bin", dir);
    SetDllDirectoryW(path);
    swprintf(path, MAX_PATH, L"%ls\\runtime\\bin\\server\\jvm.dll", dir);
    HMODULE jvm = LoadLibraryW(path);
    if (!jvm) { fail(L"не найдена встроенная Java"); return 1; }
    CreateJavaVM_t create = (CreateJavaVM_t)GetProcAddress(jvm, "JNI_CreateJavaVM");
    if (!create) { fail(L"повреждена встроенная Java"); return 1; }

    wchar_t self[MAX_PATH], prop[MAX_PATH + 32];
    GetModuleFileNameW(NULL, self, MAX_PATH);
    swprintf(prop, MAX_PATH + 32, L"-Dcipherion.exe=%ls", self);
    char *opts[] = {
        classpath(), utf8(prop),
        "-Xss2m", "-Xmx512m", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "-Xshare:auto",
        "-Dfile.encoding=UTF-8", "-Dsun.java2d.d3d=false", "-Dsun.java.launcher=SUN_STANDARD",
    };
    int n = sizeof opts / sizeof *opts;
    JavaVMOption *o = calloc(n, sizeof(JavaVMOption));
    for (int i = 0; i < n; i++) o[i].optionString = opts[i];
    JavaVMInitArgs args = { JNI_VERSION_10, n, o, JNI_TRUE };
    JavaVM *vm; JNIEnv *env;
    if (create(&vm, (void **)&env, &args) != JNI_OK) { fail(L"Java не стартовала"); return 1; }

    jclass main = (*env)->FindClass(env, "io/cipherion/desktop/MainKt");
    jmethodID m = main ? (*env)->GetStaticMethodID(env, main, "main", "([Ljava/lang/String;)V") : NULL;
    if (!m) { (*env)->ExceptionDescribe(env); fail(L"не найдены файлы приложения"); return 1; }
    jclass str = (*env)->FindClass(env, "java/lang/String");
    jobjectArray jargs = (*env)->NewObjectArray(env, g_argc > 1 ? g_argc - 1 : 0, str, NULL);
    for (int i = 1; i < g_argc; i++)
        (*env)->SetObjectArrayElement(env, jargs, i - 1, (*env)->NewString(env, (const jchar *)g_argv[i], (jsize)wcslen(g_argv[i])));
    (*env)->CallStaticVoidMethod(env, main, m, jargs);
    if ((*env)->ExceptionCheck(env)) (*env)->ExceptionDescribe(env);
    /* Ждёт, пока работают окна приложения (не-демонические потоки), как java.exe. */
    (*vm)->DetachCurrentThread(vm);
    (*vm)->DestroyJavaVM(vm);
    return 0;
}

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, PWSTR cmd, int show) {
    GetModuleFileNameW(NULL, dir, MAX_PATH);
    wchar_t *slash = wcsrchr(dir, L'\\');
    if (slash) *slash = 0;
    SetCurrentDirectoryW(dir);
    g_argv = CommandLineToArgvW(GetCommandLineW(), &g_argc);
    /* Основной поток Java — с большим стеком, как у java.exe. */
    HANDLE t = CreateThread(NULL, 8 << 20, run, NULL, STACK_SIZE_PARAM_IS_A_RESERVATION, NULL);
    if (!t) { fail(L"нет памяти"); return 1; }
    WaitForSingleObject(t, INFINITE);
    DWORD code = 0;
    GetExitCodeThread(t, &code);
    return (int)code;
}

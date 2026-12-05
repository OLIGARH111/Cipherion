package io.cipherion.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.content.Intent
import android.net.Uri
import io.cipherion.app.CipherionApp
import io.cipherion.app.R
import io.cipherion.app.data.ApiException
import kotlinx.coroutines.launch

@Composable
fun AuthScreen() {
    val c = LocalCipher.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var needCode by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy) return
        busy = true; error = null
        scope.launch {
            try { CipherionApp.repo.signIn(username, password, code.ifBlank { null }) }
            catch (e: ApiException) { if (e.need == "secondFactor") { needCode = true; error = if (code.isBlank()) null else e.message } else error = e.message }
            catch (e: Exception) { error = "Не удалось подключиться. Проверьте интернет." }
            finally { busy = false }
        }
    }

    val fieldColors = OutlinedTextFieldDefaults.colors(focusedBorderColor = c.accent, unfocusedBorderColor = c.divider, focusedLabelColor = c.accent, cursorColor = c.accent)
    Column(
        Modifier.fillMaxSize().background(c.bg).safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Spacer(Modifier.height(48.dp))
        Image(painterResource(R.drawable.logo), null, Modifier.size(96.dp).clip(RoundedCornerShape(24.dp)))
        Spacer(Modifier.height(20.dp))
        Text("Cipherion", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = c.text)
        Text("Войдите в свой аккаунт", color = c.muted, modifier = Modifier.padding(top = 6.dp))
        Spacer(Modifier.height(28.dp))
        OutlinedTextField(username, { username = it.trim() }, label = { Text("Username") }, singleLine = true, colors = fieldColors,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next), modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(password, { password = it }, label = { Text("Пароль") }, singleLine = true, colors = fieldColors,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = if (needCode) ImeAction.Next else ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { submit() }), modifier = Modifier.fillMaxWidth())
        if (needCode) {
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(code, { code = it }, label = { Text("Код 2FA или резервный код") }, singleLine = true, colors = fieldColors,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { submit() }), modifier = Modifier.fillMaxWidth())
        }
        error?.let { Text(it, color = c.danger, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 14.dp)) }
        Spacer(Modifier.height(22.dp))
        Button(onClick = ::submit, enabled = !busy && username.length >= 3 && password.isNotEmpty(), shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = c.onAccent), modifier = Modifier.fillMaxWidth().height(52.dp)) {
            if (busy) CircularProgressIndicator(Modifier.size(22.dp), color = c.onAccent, strokeWidth = 2.dp) else Text("Войти", fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
        }
        TextButton(onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(CipherionApp.repo.api.origin + "/"))) }, modifier = Modifier.padding(top = 8.dp)) {
            Text("Регистрация и восстановление — на сайте", color = c.accent)
        }
        Spacer(Modifier.height(32.dp))
    }
}

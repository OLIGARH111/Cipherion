package io.cipherion.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.cipherion.app.data.Chat
import io.cipherion.app.data.User

// Значки у имени, как verifiedBadge()/vipBadge() в public/ui.js: синяя «печать» с галочкой
// у подтверждённых аккаунтов и золотая метка VIP (слово VIP или выбранный эмодзи / стикер).

private const val SealPath = "M12 1.6l2.6 1.9 3.2-.1 1 3.1 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3.1-3.2-.1L12 22.4l-2.6-1.9-3.2.1-1-3.1-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3.1 3.2.1z"
private const val TickPath = "M7.6 12.3l3 3 5.8-6.2"
private val SealBlue = Color(0xFF3B9CF6)
val VipGold = Color(0xFFE8C46A)

@Composable
fun VerifiedSeal(size: Dp, modifier: Modifier = Modifier) {
    val seal = remember { PathParser().parsePathString(SealPath).toPath() }
    val tick = remember { PathParser().parsePathString(TickPath).toPath() }
    Canvas(modifier.size(size)) {
        val k = this.size.minDimension / 24f
        scale(k, k, pivot = androidx.compose.ui.geometry.Offset.Zero) {
            drawPath(seal, SealBlue)
            drawPath(tick, Color.White, style = Stroke(2.2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

/** Метка VIP: «✦» показывается словом VIP на золотой плашке, остальное — эмодзи или стикер. */
@Composable
fun VipMark(badge: String?, size: Dp, modifier: Modifier = Modifier) {
    val value = badge?.takeIf { it.isNotBlank() && it != "null" } ?: "✦"
    if (value == "✦") Text("VIP", color = Color(0xFF1D1400), fontSize = (size.value * .62f).coerceAtLeast(9f).sp, fontWeight = FontWeight.ExtraBold,
        letterSpacing = .6.sp, lineHeight = (size.value * .9f).sp,
        modifier = modifier.clip(RoundedCornerShape((size.value * .3f).dp)).background(Brush.linearGradient(listOf(Color(0xFFFFE28A), Color(0xFFF2B53C))))
            .padding(horizontal = (size.value * .28f).dp, vertical = 0.dp))
    else ProfileToken(value, size.value * .85f, VipGold, modifier, color = VipGold)
}

/** Галочка и VIP рядом с именем; ничего не рисует, если значков нет. */
@Composable
fun NameBadges(verified: Boolean, vip: Boolean, badge: String?, size: Dp = 16.dp, modifier: Modifier = Modifier) {
    if (!verified && !vip) return
    Row(modifier.padding(start = 5.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        if (verified) VerifiedSeal(size)
        if (vip) VipMark(badge, size)
    }
}

@Composable
fun NameBadges(user: User?, size: Dp = 16.dp, modifier: Modifier = Modifier) =
    NameBadges(user?.verified == true, user?.vip == true, user?.vipBadge, size, modifier)

@Composable
fun NameBadges(chat: Chat, size: Dp = 16.dp, modifier: Modifier = Modifier) =
    NameBadges(chat.verified, chat.vip, chat.vipBadge, size, modifier)

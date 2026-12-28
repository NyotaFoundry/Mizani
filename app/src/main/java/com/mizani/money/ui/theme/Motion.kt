package com.mizani.money.ui.theme

import android.app.ActivityManager
import android.content.Context
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.mizani.money.core.model.MotionMode

internal val LocalMotion = staticCompositionLocalOf { MotionMode.REDUCED }

@Composable
internal fun rememberMotion(preference: MotionMode): MotionMode {
    val context = LocalContext.current
    fun current() = preference.resolve(
        animations = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f,
        powerSave = context.getSystemService(PowerManager::class.java)?.isPowerSaveMode == true,
        lowRam = context.getSystemService(ActivityManager::class.java)?.isLowRamDevice == true,
    )
    var motion by remember(context, preference) { mutableStateOf(current()) }
    LifecycleResumeEffect(context, preference) {
        motion = current()
        onPauseOrDispose { }
    }
    return motion
}

@Composable
internal fun Modifier.pressScale(source: MutableInteractionSource): Modifier {
    if (LocalMotion.current != MotionMode.FULL) return this
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.96f else 1f, tween(120), label = "press")
    return graphicsLayer { scaleX = scale; scaleY = scale }
}

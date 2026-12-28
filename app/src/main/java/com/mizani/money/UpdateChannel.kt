package com.mizani.money

import android.content.Context
import android.os.Build

/** Missing or stale installer metadata must never turn a Play artifact into a direct APK. */
internal inline fun usesPlayUpdates(buildType: String, installer: () -> String?): Boolean =
    when (buildType) {
        "direct", "debug" -> installer() == "com.android.vending"
        else -> true
    }

@Suppress("DEPRECATION")
internal fun Context.usesPlayUpdates(): Boolean = usesPlayUpdates(BuildConfig.BUILD_TYPE) {
    try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            packageManager.getInstallSourceInfo(packageName).installingPackageName
        } else {
            packageManager.getInstallerPackageName(packageName)
        }
    } catch (_: android.content.pm.PackageManager.NameNotFoundException) {
        null
    } catch (_: SecurityException) {
        null
    }
}

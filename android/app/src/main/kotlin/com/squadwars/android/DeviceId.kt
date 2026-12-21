package com.squadwars.android

import android.content.Context
import android.provider.Settings

/**
 * Stable anonymous device identifier — uses ANDROID_ID.
 * No PII, no permissions needed. Consistent across app reinstalls
 * on the same device (unless factory reset).
 */
object DeviceId {
    fun get(context: Context): String =
        Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
            ?: "unknown"
}

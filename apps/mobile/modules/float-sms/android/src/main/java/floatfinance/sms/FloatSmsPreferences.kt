package floatfinance.sms

import android.content.Context

object FloatSmsPreferences {
    private const val PREFS_NAME = "float_sms_prefs"
    private const val KEY_AUTO_ENABLED = "auto_tracking_enabled"
    private const val KEY_NOTIF_ENABLED = "notif_enabled"
    private const val KEY_ALLOWLIST = "sender_allowlist"
    private const val KEY_EXCLUDED = "excluded_senders"

    fun isAutoTrackingEnabled(ctx: Context): Boolean {
        return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_AUTO_ENABLED, false)
    }

    fun setAutoTrackingEnabled(ctx: Context, enabled: Boolean) {
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_AUTO_ENABLED, enabled)
            .apply()
    }

    fun isNotificationsEnabled(ctx: Context): Boolean {
        return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_NOTIF_ENABLED, true)
    }

    fun setNotificationsEnabled(ctx: Context, enabled: Boolean) {
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_NOTIF_ENABLED, enabled)
            .apply()
    }

    fun saveAllowlistConfig(ctx: Context, allowlist: List<String>, excluded: List<String>) {
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putStringSet(KEY_ALLOWLIST, allowlist.toSet())
            .putStringSet(KEY_EXCLUDED, excluded.toSet())
            .apply()
    }

    fun getAllowlist(ctx: Context): List<String> {
        val stored = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getStringSet(KEY_ALLOWLIST, null)
        return stored?.toList() ?: listOf(
            "HDFCBK", "SBIINB", "SBIPSG", "SBIUPI", "ICICIB", "AXISBK",
            "KOTAKB", "FEDBNK", "SIBSMS", "GPAY", "PHONEPE", "PAYTM"
        )
    }

    fun getExcludedSenders(ctx: Context): Set<String> {
        return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getStringSet(KEY_EXCLUDED, emptySet()) ?: emptySet()
    }
}

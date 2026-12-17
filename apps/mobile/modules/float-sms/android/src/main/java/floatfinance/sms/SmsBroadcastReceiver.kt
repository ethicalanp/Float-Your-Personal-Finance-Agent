package floatfinance.sms

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Telephony
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.Executors

class SmsBroadcastReceiver : BroadcastReceiver() {
    companion object {
        private val EXECUTOR = Executors.newSingleThreadExecutor()
        private const val CHANNEL_ID = "float_sms_alerts"
        private const val NOTIF_ID = 41902
    }

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val appCtx = context.applicationContext
        if (!FloatSmsPreferences.isAutoTrackingEnabled(appCtx)) return
        if (ContextCompat.checkSelfPermission(appCtx, Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) {
            return
        }

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) return

        val pendingResult = goAsync()
        EXECUTOR.execute {
            try {
                val bySender = LinkedHashMap<String, StringBuilder>()
                var latestTs = System.currentTimeMillis()
                for (sms in messages) {
                    val sender = sms.originatingAddress ?: ""
                    val body = sms.messageBody ?: ""
                    latestTs = maxOf(latestTs, sms.timestampMillis)
                    bySender.getOrPut(sender) { StringBuilder() }.append(body)
                }

                val parts = bySender.entries.mapIndexed { idx, (sender, sb) ->
                    RawSmsPart(
                        id = latestTs + idx,
                        sender = sender,
                        body = sb.toString(),
                        timestampMs = latestTs,
                        threadId = 0L
                    )
                }

                val filtered = SmsFilter.filterAndJoin(
                    parts = parts,
                    senderAllowlist = FloatSmsPreferences.getAllowlist(appCtx),
                    excludedSenders = FloatSmsPreferences.getExcludedSenders(appCtx)
                )

                if (filtered.isEmpty()) return@execute

                // Encrypt and queue only financial items; never log or store non-financial SMS
                SmsEncryptedQueue.enqueue(appCtx, filtered)
                val deliveredForeground = FloatSmsModule.notifyForegroundIfActive(filtered)
                if (!deliveredForeground && FloatSmsPreferences.isNotificationsEnabled(appCtx)) {
                    showPrivacySafeNotification(appCtx)
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    private fun showPrivacySafeNotification(ctx: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Transaction Alerts",
                NotificationManager.IMPORTANCE_DEFAULT
            )
            nm.createNotificationChannel(channel)
        }
        val notif = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Float")
            .setContentText("New transaction detected")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .build()
        nm.notify(NOTIF_ID, notif)
    }
}

package floatfinance.sms

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.provider.Telephony
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors

class FloatSmsModule : Module() {
    companion object {
        private val SCAN_EXECUTOR = Executors.newSingleThreadExecutor()
        @Volatile
        private var activeInstance: FloatSmsModule? = null

        fun notifyForegroundIfActive(messages: List<FilteredSmsMessage>): Boolean {
            val inst = activeInstance ?: return false
            return try {
                inst.sendEvent(
                    "onSmsTransactionReceived",
                    mapOf(
                        "count" to messages.size,
                        "messages" to messages.map {
                            mapOf(
                                "id" to it.id,
                                "sender" to it.sender,
                                "body" to it.body,
                                "timestampMs" to it.timestampMs,
                                "simSlot" to it.simSlot
                            )
                        }
                    )
                )
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    override fun definition() = ModuleDefinition {
        Name("FloatSms")

        Events("onSmsScanProgress", "onSmsTransactionReceived")

        OnCreate {
            activeInstance = this@FloatSmsModule
        }

        OnDestroy {
            if (activeInstance === this@FloatSmsModule) {
                activeInstance = null
            }
        }

        Function("isSupported") {
            true
        }

        AsyncFunction("hasPermission") {
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            val readOk = ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED
            val recvOk = ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
            readOk && recvOk
        }

        AsyncFunction("requestPermission") { promise: Promise ->
            val permissions = appContext.permissions
            if (permissions == null) {
                promise.resolve("denied")
                return@AsyncFunction
            }
            permissions.askForPermissions(
                { result ->
                    val readGranted = result[Manifest.permission.READ_SMS]?.status?.name?.equals("granted", true) == true
                    val recvGranted = result[Manifest.permission.RECEIVE_SMS]?.status?.name?.equals("granted", true) == true
                    if (readGranted && recvGranted) {
                        promise.resolve("granted")
                    } else {
                        val act = appContext.currentActivity
                        val canAskRead = act != null && ActivityCompat.shouldShowRequestPermissionRationale(act, Manifest.permission.READ_SMS)
                        val canAskRecv = act != null && ActivityCompat.shouldShowRequestPermissionRationale(act, Manifest.permission.RECEIVE_SMS)
                        val readCanAsk = result[Manifest.permission.READ_SMS]?.canAskAgain != false
                        if (!readCanAsk || (!canAskRead && !canAskRecv && result[Manifest.permission.READ_SMS]?.canAskAgain == false)) {
                            promise.resolve("never_ask_again")
                        } else {
                            promise.resolve("denied")
                        }
                    }
                },
                Manifest.permission.READ_SMS,
                Manifest.permission.RECEIVE_SMS
            )
        }

        AsyncFunction("openAppSettings") {
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", ctx.packageName, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
            true
        }

        AsyncFunction("setAutoTrackingEnabled") { enabled: Boolean ->
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            FloatSmsPreferences.setAutoTrackingEnabled(ctx, enabled)
            val pm = ctx.packageManager
            val comp = ComponentName(ctx, SmsBroadcastReceiver::class.java)
            val newState = if (enabled) {
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            } else {
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED
            }
            pm.setComponentEnabledSetting(comp, newState, PackageManager.DONT_KILL_APP)
            if (!enabled) {
                SmsEncryptedQueue.clear(ctx)
            }
            true
        }

        AsyncFunction("setNotificationEnabled") { enabled: Boolean ->
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            FloatSmsPreferences.setNotificationsEnabled(ctx, enabled)
            true
        }

        AsyncFunction("syncAllowlistConfig") { allowlist: List<String>, excluded: List<String> ->
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            FloatSmsPreferences.saveAllowlistConfig(ctx, allowlist, excluded)
            true
        }

        AsyncFunction("drainRealtimeQueue") {
            val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any>>()
            SmsEncryptedQueue.drain(ctx).map {
                mapOf(
                    "id" to it.id,
                    "sender" to it.sender,
                    "body" to it.body,
                    "timestampMs" to it.timestampMs,
                    "simSlot" to it.simSlot
                )
            }
        }

        AsyncFunction("scanInbox") { options: Map<String, Any?>, promise: Promise ->
            val ctx = appContext.reactContext
            if (ctx == null) {
                promise.resolve(emptyMap<String, Any>())
                return@AsyncFunction
            }
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
                promise.reject("ERR_SMS_PERM", "READ_SMS permission not granted", SecurityException("READ_SMS not granted"))
                return@AsyncFunction
            }

            SCAN_EXECUTOR.execute {
                try {
                    val sinceMs = (options["sinceMs"] as? Number)?.toLong() ?: (System.currentTimeMillis() - 90L * 86_400_000L)
                    val lastId = (options["lastId"] as? Number)?.toLong() ?: 0L
                    val hardCap = ((options["maxMessages"] as? Number)?.toInt() ?: 5000).coerceIn(1, 50_000)
                    val pageSize = ((options["pageSize"] as? Number)?.toInt() ?: 500).coerceIn(50, 500)
                    @Suppress("UNCHECKED_CAST")
                    val allowlist = (options["senderAllowlist"] as? List<String>) ?: emptyList()
                    @Suppress("UNCHECKED_CAST")
                    val excluded = ((options["excludedSenders"] as? List<String>) ?: emptyList()).toSet()
                    FloatSmsPreferences.saveAllowlistConfig(ctx, allowlist, excluded.toList())

                    val allowSet = SmsFilter.buildNormalizedSet(allowlist)
                    val collected = ArrayList<RawSmsPart>(minOf(hardCap, 1024))
                    var totalRead = 0
                    var page = 0
                    var cursorDate = sinceMs
                    var cursorId = lastId
                    var maxSeenDate = sinceMs
                    var maxSeenId = lastId

                    val projection = arrayOf(
                        Telephony.Sms._ID,
                        Telephony.Sms.ADDRESS,
                        Telephony.Sms.BODY,
                        Telephony.Sms.DATE,
                        Telephony.Sms.THREAD_ID
                    )
                    val selection = "(${Telephony.Sms.DATE} > ?) OR (${Telephony.Sms.DATE} = ? AND ${Telephony.Sms._ID} > ?)"

                    while (totalRead < hardCap) {
                        val limit = minOf(pageSize, hardCap - totalRead)
                        val selectionArgs = arrayOf(cursorDate.toString(), cursorDate.toString(), cursorId.toString())
                        val sortOrder = "${Telephony.Sms.DATE} ASC, ${Telephony.Sms._ID} ASC LIMIT $limit"
                        val cursor = ctx.contentResolver.query(
                            Telephony.Sms.Inbox.CONTENT_URI,
                            projection,
                            selection,
                            selectionArgs,
                            sortOrder
                        ) ?: break

                        var rowsInPage = 0
                        cursor.use { c ->
                            val idIdx = c.getColumnIndexOrThrow(Telephony.Sms._ID)
                            val addrIdx = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
                            val bodyIdx = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
                            val dateIdx = c.getColumnIndexOrThrow(Telephony.Sms.DATE)
                            val threadIdx = c.getColumnIndexOrThrow(Telephony.Sms.THREAD_ID)

                            while (c.moveToNext()) {
                                rowsInPage++
                                val rowId = c.getLong(idIdx)
                                val rowDate = c.getLong(dateIdx)
                                cursorDate = rowDate
                                cursorId = rowId
                                if (rowDate > maxSeenDate || (rowDate == maxSeenDate && rowId > maxSeenId)) {
                                    maxSeenDate = rowDate
                                    maxSeenId = rowId
                                }
                                val sender = c.getString(addrIdx) ?: ""
                                if (!SmsFilter.isSenderAllowed(sender, allowSet)) continue
                                val body = c.getString(bodyIdx) ?: ""
                                if (SmsFilter.containsSecretOrOtp(body)) continue
                                collected.add(
                                    RawSmsPart(
                                        id = rowId,
                                        sender = sender,
                                        body = body,
                                        timestampMs = rowDate,
                                        threadId = c.getLong(threadIdx)
                                    )
                                )
                            }
                        }
                        totalRead += rowsInPage
                        page++
                        try {
                            sendEvent("onSmsScanProgress", mapOf("page" to page, "scanned" to totalRead, "matched" to collected.size))
                        } catch (_: Exception) {
                            // ignore listener absence
                        }
                        if (rowsInPage < limit) break
                    }

                    val filtered = SmsFilter.filterAndJoin(collected, allowlist, excluded)
                    promise.resolve(
                        mapOf(
                            "totalScanned" to totalRead,
                            "lastDateMs" to maxSeenDate,
                            "lastId" to maxSeenId,
                            "messages" to filtered.map {
                                mapOf(
                                    "id" to it.id,
                                    "sender" to it.sender,
                                    "body" to it.body,
                                    "timestampMs" to it.timestampMs,
                                    "simSlot" to it.simSlot
                                )
                            }
                        )
                    )
                } catch (e: Exception) {
                    promise.reject("ERR_SMS_SCAN", e.message, e)
                }
            }
        }
    }
}

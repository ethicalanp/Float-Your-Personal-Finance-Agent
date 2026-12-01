package `in`.floatfinance.sms

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.provider.Telephony
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FloatSmsModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("FloatSms")

        Function("isSupported") {
            true
        }

        AsyncFunction("hasPermission") {
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED
        }

        AsyncFunction("requestPermission") { promise: Promise ->
            val permissions = appContext.permissions
            if (permissions == null) {
                promise.resolve("denied")
                return@AsyncFunction
            }
            permissions.askForPermissions(
                { result ->
                    val status = result[Manifest.permission.READ_SMS]?.status?.name?.lowercase() ?: "denied"
                    promise.resolve(status)
                },
                Manifest.permission.READ_SMS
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

        AsyncFunction("scanInbox") { options: Map<String, Any?> ->
            val ctx = appContext.reactContext ?: return@AsyncFunction emptyMap<String, Any>()
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
                throw SecurityException("READ_SMS permission not granted")
            }

            val sinceMs = (options["sinceMs"] as? Number)?.toLong() ?: (System.currentTimeMillis() - 90L * 86_400_000L)
            val hardCap = ((options["maxMessages"] as? Number)?.toInt() ?: 5000).coerceIn(1, 50_000)
            val pageSize = ((options["pageSize"] as? Number)?.toInt() ?: 500).coerceIn(50, 2000)
            @Suppress("UNCHECKED_CAST")
            val allowlist = (options["senderAllowlist"] as? List<String>) ?: emptyList()
            @Suppress("UNCHECKED_CAST")
            val excluded = ((options["excludedSenders"] as? List<String>) ?: emptyList()).toSet()

            val collected = mutableListOf<RawSmsPart>()
            var offset = 0
            var totalRead = 0
            val projection = arrayOf(
                Telephony.Sms._ID,
                Telephony.Sms.ADDRESS,
                Telephony.Sms.BODY,
                Telephony.Sms.DATE,
                Telephony.Sms.THREAD_ID
            )
            val selection = "${Telephony.Sms.DATE} >= ?"
            val selectionArgs = arrayOf(sinceMs.toString())

            while (totalRead < hardCap) {
                val limit = minOf(pageSize, hardCap - totalRead)
                val sortOrder = "${Telephony.Sms.DATE} DESC LIMIT $limit OFFSET $offset"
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
                        val sender = c.getString(addrIdx) ?: ""
                        val body = c.getString(bodyIdx) ?: ""
                        // Native early drop for OTPs/non-allowed senders before buffering
                        if (SmsFilter.containsSecretOrOtp(body)) continue
                        collected.add(
                            RawSmsPart(
                                id = c.getLong(idIdx),
                                sender = sender,
                                body = body,
                                timestampMs = c.getLong(dateIdx),
                                threadId = c.getLong(threadIdx)
                            )
                        )
                    }
                }
                totalRead += rowsInPage
                if (rowsInPage < limit) break
                offset += rowsInPage
            }

            val filtered = SmsFilter.filterAndJoin(collected, allowlist, excluded)
            mapOf(
                "totalScanned" to totalRead,
                "messages" to filtered.map {
                    mapOf(
                        "sender" to it.sender,
                        "body" to it.body,
                        "timestampMs" to it.timestampMs,
                        "simSlot" to it.simSlot
                    )
                }
            )
        }
    }
}

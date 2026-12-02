package floatfinance.sms

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object SmsEncryptedQueue {
    private const val PREFS_NAME = "float_sms_secure_queue"
    private const val KEY_ALIAS = "float_sms_queue_aes_key"
    private const val KEY_PAYLOAD = "encrypted_queue_v1"
    private const val MAX_ITEMS = 200

    @Synchronized
    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = ks.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val ct = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        val combined = ByteArray(1 + iv.size + ct.size)
        combined[0] = iv.size.toByte()
        System.arraycopy(iv, 0, combined, 1, iv.size)
        System.arraycopy(ct, 0, combined, 1 + iv.size, ct.size)
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    private fun decrypt(encoded: String): String? {
        return try {
            val combined = Base64.decode(encoded, Base64.NO_WRAP)
            val ivLen = combined[0].toInt() and 0xFF
            val iv = combined.copyOfRange(1, 1 + ivLen)
            val ct = combined.copyOfRange(1 + ivLen, combined.size)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(ct), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized
    fun enqueue(ctx: Context, items: List<FilteredSmsMessage>) {
        if (items.isEmpty()) return
        val current = readAll(ctx).toMutableList()
        current.addAll(items)
        val trimmed = if (current.size > MAX_ITEMS) current.takeLast(MAX_ITEMS) else current
        writeAll(ctx, trimmed)
    }

    @Synchronized
    fun drain(ctx: Context): List<FilteredSmsMessage> {
        val items = readAll(ctx)
        clear(ctx)
        return items
    }

    @Synchronized
    fun clear(ctx: Context) {
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().remove(KEY_PAYLOAD).apply()
    }

    private fun readAll(ctx: Context): List<FilteredSmsMessage> {
        val enc = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString(KEY_PAYLOAD, null) ?: return emptyList()
        val jsonStr = decrypt(enc) ?: return emptyList()
        return try {
            val arr = JSONArray(jsonStr)
            List(arr.length()) { idx ->
                val obj = arr.getJSONObject(idx)
                FilteredSmsMessage(
                    id = obj.optLong("id", 0L),
                    sender = obj.getString("sender"),
                    body = obj.getString("body"),
                    timestampMs = obj.getLong("timestampMs"),
                    simSlot = obj.optInt("simSlot", 0)
                )
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun writeAll(ctx: Context, items: List<FilteredSmsMessage>) {
        val arr = JSONArray()
        for (it in items) {
            arr.put(
                JSONObject().apply {
                    put("id", it.id)
                    put("sender", it.sender)
                    put("body", it.body)
                    put("timestampMs", it.timestampMs)
                    put("simSlot", it.simSlot)
                }
            )
        }
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_PAYLOAD, encrypt(arr.toString()))
            .apply()
    }
}

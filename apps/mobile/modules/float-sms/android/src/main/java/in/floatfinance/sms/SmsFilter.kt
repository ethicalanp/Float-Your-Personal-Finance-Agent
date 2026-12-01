package `in`.floatfinance.sms

import java.util.Locale

data class RawSmsPart(
    val id: Long,
    val sender: String,
    val body: String,
    val timestampMs: Long,
    val threadId: Long,
    val subId: Int = 0
)

data class FilteredSmsMessage(
    val sender: String,
    val body: String,
    val timestampMs: Long,
    val simSlot: Int
)

object SmsFilter {
    private val FINANCIAL_KEYWORDS = listOf(
        "debited", "credited", "spent", "upi", "a/c", "acct", "account",
        "rs", "inr", "₹", "txn", "withdrawn", "emi", "ecs", "paid",
        "sent", "received", "neft", "imps", "atm", "card", "declined", "failed", "refund", "reversed"
    )

    private val SECRET_DROP_KEYWORDS = listOf(
        "otp",
        "one-time password",
        "one time password",
        "do not share",
        "don't share",
        "never share",
        "cvv",
        "pin "
    )

    private val PIN_BOUNDARY_RE = Regex("\\bpin\\b", RegexOption.IGNORE_CASE)

    fun normalizeSenderHeader(rawSender: String): String {
        val upper = rawSender.trim().uppercase(Locale.ROOT)
        // Strip DLT prefix like "AX-", "VM-", "JD-" and suffix like "-S", "-T", "-P"
        val parts = upper.split("-")
        return when {
            parts.size >= 2 && parts[0].length <= 3 -> parts[1]
            else -> upper.replace(Regex("[^A-Z0-9]"), "")
        }
    }

    fun isSenderAllowed(rawSender: String, allowlist: List<String>): Boolean {
        if (rawSender.isBlank()) return false
        val upper = rawSender.trim().uppercase(Locale.ROOT)
        // Drop DLT promotional (-P) headers natively
        if (upper.endsWith("-P")) return false
        val normalized = normalizeSenderHeader(upper)
        return allowlist.any { header ->
            val h = header.trim().uppercase(Locale.ROOT)
            h.isNotEmpty() && (normalized == h || normalized.contains(h))
        }
    }

    fun containsSecretOrOtp(body: String): Boolean {
        val lower = body.lowercase(Locale.ROOT)
        if (SECRET_DROP_KEYWORDS.any { lower.contains(it) }) return true
        return PIN_BOUNDARY_RE.containsMatchIn(lower)
    }

    fun looksFinancial(body: String): Boolean {
        val lower = body.lowercase(Locale.ROOT)
        return FINANCIAL_KEYWORDS.any { lower.contains(it) }
    }

    /**
     * Join multi-part SMS fragments from the same sender within 3 seconds,
     * then filter natively so OTPs, promo, and personal SMS never cross to JS.
     */
    fun filterAndJoin(
        parts: List<RawSmsPart>,
        senderAllowlist: List<String>,
        excludedSenders: Set<String> = emptySet()
    ): List<FilteredSmsMessage> {
        if (parts.isEmpty()) return emptyList()
        val sorted = parts.sortedBy { it.timestampMs }
        val joined = mutableListOf<RawSmsPart>()

        for (part in sorted) {
            val prev = joined.lastOrNull()
            if (prev != null &&
                prev.sender.equals(part.sender, ignoreCase = true) &&
                prev.threadId == part.threadId &&
                kotlin.math.abs(part.timestampMs - prev.timestampMs) <= 3_000L
            ) {
                joined[joined.lastIndex] = prev.copy(body = "${prev.body} ${part.body}".trim())
            } else {
                joined.add(part)
            }
        }

        val excludedNorm = excludedSenders.map { normalizeSenderHeader(it) }.toSet()
        val results = mutableListOf<FilteredSmsMessage>()
        for (msg in joined) {
            val header = normalizeSenderHeader(msg.sender)
            if (header in excludedNorm) continue
            if (!isSenderAllowed(msg.sender, senderAllowlist)) continue
            if (containsSecretOrOtp(msg.body)) continue
            if (!looksFinancial(msg.body)) continue
            results.add(
                FilteredSmsMessage(
                    sender = msg.sender.trim(),
                    body = msg.body.trim(),
                    timestampMs = msg.timestampMs,
                    simSlot = msg.subId
                )
            )
        }
        return results
    }
}

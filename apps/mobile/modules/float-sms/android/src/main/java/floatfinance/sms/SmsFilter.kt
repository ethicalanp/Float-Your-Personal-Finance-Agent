package floatfinance.sms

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
    val id: Long,
    val sender: String,
    val body: String,
    val timestampMs: Long,
    val simSlot: Int
)

data class IncrementalCursor(
    val lastDateMs: Long,
    val lastId: Long
)

object SmsFilter {
    private val FINANCIAL_KEYWORDS = arrayOf(
        "debited", "credited", "spent", "upi", "a/c", "acct", "account",
        "rs", "inr", "₹", "txn", "withdrawn", "emi", "ecs", "paid",
        "sent", "received", "neft", "imps", "atm", "card", "declined", "failed", "refund", "reversed"
    )

    private val SECRET_DROP_KEYWORDS = arrayOf(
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
    private val NON_ALNUM_RE = Regex("[^A-Z0-9]")
    private val DLT_PREFIX_RE = Regex("^[A-Z]{2}[-:\\s]")
    private val DLT_SUFFIX_RE = Regex("[-:\\s][STPG]$")
    private val PHONE_CHARS_RE = Regex("^[\\d+\\-\\s()]+$")

    fun normalizeSenderHeader(rawSender: String): String {
        var s = rawSender.trim().uppercase(Locale.ROOT)
        if (s.isEmpty()) return ""
        if (DLT_PREFIX_RE.containsMatchIn(s)) {
            s = s.substring(3)
        }
        if (DLT_SUFFIX_RE.containsMatchIn(s)) {
            s = s.substring(0, s.length - 2)
        }
        return NON_ALNUM_RE.replace(s, "")
    }

    /**
     * Privacy-safe display label for ignored senders:
     * - Phone numbers (7+ digits): masks last 4 digits (e.g. +9198765****)
     * - Alphanumeric DLT headers: kept trimmed (max 24 chars), never bodies.
     */
    fun maskIgnoredSender(rawSender: String): String {
        val trimmed = rawSender.trim()
        if (trimmed.isEmpty()) return "UNKNOWN"
        val digits = trimmed.filter { it.isDigit() }
        if (digits.length >= 7 && PHONE_CHARS_RE.matches(trimmed)) {
            val prefix = if (trimmed.startsWith("+")) "+" else ""
            val keep = maxOf(0, digits.length - 4)
            return "$prefix${digits.substring(0, keep)}****"
        }
        return trimmed.take(24)
    }

    fun buildNormalizedSet(items: Collection<String>): HashSet<String> {
        val set = HashSet<String>(items.size * 2)
        for (item in items) {
            val clean = normalizeSenderHeader(item)
            if (clean.isNotEmpty()) {
                set.add(clean)
            }
        }
        return set
    }

    fun isSenderAllowed(rawSender: String, allowlistSet: Set<String>): Boolean {
        if (rawSender.isBlank() || allowlistSet.isEmpty()) return false
        val normalized = normalizeSenderHeader(rawSender)
        if (normalized.isEmpty()) return false
        if (normalized in allowlistSet) return true
        for (h in allowlistSet) {
            if (h.length >= 5 && normalized.contains(h)) return true
        }
        return false
    }

    fun isSenderAllowed(rawSender: String, allowlist: List<String>): Boolean {
        return isSenderAllowed(rawSender, buildNormalizedSet(allowlist))
    }

    fun containsSecretOrOtp(body: String): Boolean {
        val lower = body.lowercase(Locale.ROOT)
        for (kw in SECRET_DROP_KEYWORDS) {
            if (lower.contains(kw)) return true
        }
        return PIN_BOUNDARY_RE.containsMatchIn(lower)
    }

    fun looksFinancial(body: String): Boolean {
        val lower = body.lowercase(Locale.ROOT)
        for (kw in FINANCIAL_KEYWORDS) {
            if (lower.contains(kw)) return true
        }
        return false
    }

    fun shouldIncludeAfterCursor(dateMs: Long, id: Long, cursor: IncrementalCursor?): Boolean {
        if (cursor == null) return true
        return dateMs > cursor.lastDateMs || (dateMs == cursor.lastDateMs && id > cursor.lastId)
    }

    /**
     * Join multi-part SMS fragments from the same sender within 3 seconds,
     * then filter natively so OTPs, promo, and personal SMS never cross to JS.
     */
    fun filterAndJoin(
        parts: List<RawSmsPart>,
        senderAllowlist: List<String>,
        excludedSenders: Set<String> = emptySet(),
        cursor: IncrementalCursor? = null
    ): List<FilteredSmsMessage> {
        if (parts.isEmpty() || senderAllowlist.isEmpty()) return emptyList()
        val allowlistSet = buildNormalizedSet(senderAllowlist)
        val excludedNorm = HashSet<String>(excludedSenders.size * 2)
        for (s in excludedSenders) {
            val norm = normalizeSenderHeader(s)
            if (norm.isNotEmpty()) excludedNorm.add(norm)
        }

        val sorted = if (parts.size > 1) parts.sortedWith(compareBy<RawSmsPart> { it.timestampMs }.thenBy { it.id }) else parts
        val joined = ArrayList<RawSmsPart>(sorted.size)

        for (part in sorted) {
            if (!shouldIncludeAfterCursor(part.timestampMs, part.id, cursor)) continue
            val prev = joined.lastOrNull()
            if (prev != null &&
                prev.sender.equals(part.sender, ignoreCase = true) &&
                prev.threadId == part.threadId &&
                kotlin.math.abs(part.timestampMs - prev.timestampMs) <= 3_000L
            ) {
                joined[joined.lastIndex] = prev.copy(
                    id = maxOf(prev.id, part.id),
                    timestampMs = maxOf(prev.timestampMs, part.timestampMs),
                    body = "${prev.body} ${part.body}".trim()
                )
            } else {
                joined.add(part)
            }
        }

        val results = ArrayList<FilteredSmsMessage>(joined.size / 4 + 4)
        for (msg in joined) {
            val header = normalizeSenderHeader(msg.sender)
            if (header in excludedNorm) continue
            if (!isSenderAllowed(msg.sender, allowlistSet)) continue
            if (containsSecretOrOtp(msg.body)) continue
            if (!looksFinancial(msg.body)) continue
            results.add(
                FilteredSmsMessage(
                    id = msg.id,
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

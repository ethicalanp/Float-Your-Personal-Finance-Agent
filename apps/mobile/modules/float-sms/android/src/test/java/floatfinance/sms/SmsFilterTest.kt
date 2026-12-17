package floatfinance.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SmsFilterTest {
    private val allowlist = listOf("HDFCBK", "SBIINB", "FEDBNK", "SIBSMS", "GPAY", "ICICIB", "AXISBK", "PAYTM")

    @Test
    fun `otp messages never pass even from bank header`() {
        val parts = listOf(
            RawSmsPart(1, "AX-HDFCBK-S", "Your OTP is 482910 for Rs 5000 txn. Do not share OTP.", 1000L, 10L),
            RawSmsPart(2, "VM-SBIINB", "One-Time Password 991203 for a/c XX1234", 2000L, 11L),
            RawSmsPart(3, "JD-FEDBNK", "Never share your PIN or CVV for card ending 4421", 3000L, 12L)
        )
        val out = SmsFilter.filterAndJoin(parts, allowlist)
        assertTrue(out.isEmpty())
    }

    @Test
    fun `promotional and personal messages never pass`() {
        val parts = listOf(
            RawSmsPart(1, "AX-HDFCBK-P", "Pre-approved personal loan up to Rs 5,00,000! Apply now", 1000L, 10L),
            RawSmsPart(2, "+919876543210", "Hey send me Rs 500 on UPI", 2000L, 11L)
        )
        val out = SmsFilter.filterAndJoin(parts, allowlist)
        assertTrue(out.isEmpty())
    }

    @Test
    fun `synthetic financial sms passes and multi-part joins`() {
        val parts = listOf(
            RawSmsPart(1, "JD-FEDBNK-S", "Rs.1,250.00 debited from A/c XX4321", 10_000L, 20L),
            RawSmsPart(2, "JD-FEDBNK-S", "to UPI/swiggy@icici Ref 991122", 11_000L, 20L)
        )
        val out = SmsFilter.filterAndJoin(parts, allowlist)
        assertEquals(1, out.size)
        assertTrue(out[0].body.contains("Ref 991122"))
        assertFalse(SmsFilter.containsSecretOrOtp(out[0].body))
    }

    @Test
    fun `incremental cursor filters by date and id tie-breaker`() {
        val parts = listOf(
            RawSmsPart(10, "AX-HDFCBK-S", "Rs 100 debited from A/c XX1111 via UPI", 5000L, 1L),
            RawSmsPart(11, "AX-HDFCBK-S", "Rs 200 debited from A/c XX1111 via UPI", 5000L, 2L),
            RawSmsPart(12, "AX-HDFCBK-S", "Rs 300 credited to A/c XX1111 via NEFT", 6000L, 3L)
        )
        val out = SmsFilter.filterAndJoin(parts, allowlist, cursor = IncrementalCursor(5000L, 10L))
        assertEquals(2, out.size)
        assertEquals(11L, out[0].id)
        assertEquals(12L, out[1].id)
    }

    @Test
    fun `benchmark 10000 synthetic messages completes well under 2 seconds`() {
        val parts = ArrayList<RawSmsPart>(10_000)
        for (i in 0 until 10_000) {
            val part = when (i % 4) {
                0 -> RawSmsPart(i.toLong(), "AX-HDFCBK-S", "INR 450.00 debited from A/c XX1234 at Swiggy Ref $i", 1_700_000_000_000L + i, i.toLong())
                1 -> RawSmsPart(i.toLong(), "VM-SBIINB-S", "Your OTP for Rs 500 is 123456. Do not share.", 1_700_000_000_000L + i, i.toLong())
                2 -> RawSmsPart(i.toLong(), "JD-FEDBNK-P", "Pre-approved loan up to Rs 2,00,000!", 1_700_000_000_000L + i, i.toLong())
                else -> RawSmsPart(i.toLong(), "+919876543210", "Hey call me back", 1_700_000_000_000L + i, i.toLong())
            }
            parts.add(part)
        }
        val startNs = System.nanoTime()
        val out = SmsFilter.filterAndJoin(parts, allowlist)
        val elapsedMs = (System.nanoTime() - startNs) / 1_000_000.0
        println("KOTLIN_10K_FILTER_BENCHMARK_MS=$elapsedMs matched=${out.size}")
        assertEquals(2500, out.size)
        assertTrue("10k filter took ${elapsedMs}ms (limit 2000ms)", elapsedMs < 2000.0)
    }
}

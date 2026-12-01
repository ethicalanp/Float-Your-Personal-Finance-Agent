package `in`.floatfinance.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SmsFilterTest {
    private val allowlist = listOf("HDFCBK", "SBIINB", "FEDBNK", "SIBSMS", "GPAY")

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
}

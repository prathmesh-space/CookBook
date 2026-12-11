package com.cookbook.app.cooking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class StepTimerExtractorTest {

    @Test
    fun `extracts simple minute and second durations`() {
        val timers = extractStepTimers("Simmer for 15 minutes, then rest 45 seconds.")
        assertEquals(
            listOf(
                StepTimerSpec(id = "15-min-900", label = "15 min", durationSeconds = 900),
                StepTimerSpec(id = "45-sec-45", label = "45 sec", durationSeconds = 45),
            ),
            timers,
        )
    }

    @Test
    fun `uses lower bound for range expressions`() {
        val timers = extractStepTimers("Bake for 10-12 minutes or 1 to 2 hours until golden.")
        assertEquals(
            listOf(
                StepTimerSpec(id = "10-12-min-600", label = "10-12 min", durationSeconds = 600),
                StepTimerSpec(id = "1-2-hr-3600", label = "1-2 hr", durationSeconds = 3600),
            ),
            timers,
        )
    }

    @Test
    fun `extracts compound hour and minute durations`() {
        val timers = extractStepTimers("Braise low for 1 hr and 30 mins.")
        assertEquals(
            listOf(
                StepTimerSpec(id = "1-hr-30-min-5400", label = "1 hr 30 min", durationSeconds = 5400),
            ),
            timers,
        )
    }

    @Test
    fun `extracts fractional and decimal durations`() {
        val timers = extractStepTimers("Chill for 1 1/2 hours or steep 2.5 mins.")
        assertEquals(
            listOf(
                StepTimerSpec(id = "1-1/2-hr-5400", label = "1 1/2 hr", durationSeconds = 5400),
                StepTimerSpec(id = "2.5-min-150", label = "2.5 min", durationSeconds = 150),
            ),
            timers,
        )
    }

    @Test
    fun `deduplicates identical timer specs and ignores blank or zero`() {
        assertTrue(extractStepTimers("   ").isEmpty())
        assertTrue(extractStepTimers("Cook for 0 minutes.").isEmpty())
        val timers = extractStepTimers("Whisk 2 mins, rest 2 minutes.")
        assertEquals(1, timers.size)
        assertEquals(120, timers.first().durationSeconds)
    }

    @Test
    fun `formats timer clock as MM SS or H MM SS`() {
        assertEquals("00:00", formatTimerClock(0))
        assertEquals("05:09", formatTimerClock(309))
        assertEquals("1:05:00", formatTimerClock(3900))
    }
}

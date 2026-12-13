package com.cookbook.app.cooking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CookingTimerEngineTest {

    @Test
    fun `runs concurrent timers and reports completion on tick`() {
        var nowMs = 1_000L
        val engine = CookingTimerEngine(clockMs = { nowMs })

        val t1 = engine.startTimer(
            stepNumber = 1,
            spec = StepTimerSpec(id = "5-min-300", label = "5 min", durationSeconds = 300),
        )
        val t2 = engine.startTimer(
            stepNumber = 2,
            spec = StepTimerSpec(id = "10-sec-10", label = "10 sec", durationSeconds = 10),
        )

        assertEquals(2, engine.timers.value.size)
        assertEquals(TimerStatus.Running, t1.status)
        assertEquals(TimerStatus.Running, t2.status)

        nowMs += 10_000L
        val completed = engine.tick()

        assertEquals(listOf(t2.instanceId), completed.map { it.instanceId })
        val updatedT1 = engine.timers.value.first { it.instanceId == t1.instanceId }
        val updatedT2 = engine.timers.value.first { it.instanceId == t2.instanceId }
        assertEquals(290, updatedT1.remainingSeconds)
        assertEquals(TimerStatus.Running, updatedT1.status)
        assertEquals(0, updatedT2.remainingSeconds)
        assertEquals(TimerStatus.Done, updatedT2.status)
    }

    @Test
    fun `supports pause, resume, addMinute, reset, and dismiss`() {
        var nowMs = 10_000L
        val engine = CookingTimerEngine(clockMs = { nowMs })

        val timer = engine.startTimer(
            stepNumber = 1,
            spec = StepTimerSpec(id = "1-min-60", label = "1 min", durationSeconds = 60),
        )

        nowMs += 15_000L
        engine.tick()
        engine.pauseTimer(timer.instanceId)
        val paused = engine.timers.value.single()
        assertEquals(TimerStatus.Paused, paused.status)
        assertEquals(45, paused.remainingSeconds)

        // Advancing clock while paused does not reduce remainingSeconds.
        nowMs += 30_000L
        engine.tick()
        assertEquals(45, engine.timers.value.single().remainingSeconds)

        // +1m adds 60 seconds while paused or running.
        engine.addMinute(timer.instanceId)
        assertEquals(105, engine.timers.value.single().remainingSeconds)

        engine.resumeTimer(timer.instanceId)
        assertEquals(TimerStatus.Running, engine.timers.value.single().status)

        nowMs += 5_000L
        engine.tick()
        assertEquals(100, engine.timers.value.single().remainingSeconds)

        engine.resetTimer(timer.instanceId)
        val reset = engine.timers.value.single()
        assertEquals(TimerStatus.Paused, reset.status)
        assertEquals(60, reset.remainingSeconds)

        engine.dismissTimer(timer.instanceId)
        assertTrue(engine.timers.value.isEmpty())
    }
}

package com.cookbook.app.cooking

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.ceil

enum class TimerStatus {
    Running,
    Paused,
    Done,
}

data class ActiveCookingTimer(
    val instanceId: String,
    val stepNumber: Int,
    val label: String,
    val totalSeconds: Int,
    val remainingSeconds: Int,
    val endsAtMs: Long?,
    val status: TimerStatus,
)

class CookingTimerEngine(
    private val clockMs: () -> Long = { System.currentTimeMillis() },
) {
    private val _timers = MutableStateFlow<List<ActiveCookingTimer>>(emptyList())
    val timers: StateFlow<List<ActiveCookingTimer>> = _timers.asStateFlow()

    private var nextSequence = 1L

    fun startTimer(stepNumber: Int, spec: StepTimerSpec): ActiveCookingTimer {
        val nowMs = clockMs()
        val safeDuration = spec.durationSeconds.coerceAtLeast(1)
        val instanceId = "$stepNumber-${spec.id}-${nextSequence++}"
        val timer = ActiveCookingTimer(
            instanceId = instanceId,
            stepNumber = stepNumber,
            label = spec.label,
            totalSeconds = safeDuration,
            remainingSeconds = safeDuration,
            endsAtMs = nowMs + safeDuration * 1000L,
            status = TimerStatus.Running,
        )
        _timers.value = _timers.value + timer
        return timer
    }

    fun pauseTimer(instanceId: String) {
        val nowMs = clockMs()
        _timers.value = _timers.value.map { timer ->
            if (timer.instanceId != instanceId || timer.status != TimerStatus.Running) {
                timer
            } else {
                val synced = syncFromClock(timer, nowMs)
                if (synced.status == TimerStatus.Done) {
                    synced
                } else {
                    synced.copy(status = TimerStatus.Paused, endsAtMs = null)
                }
            }
        }
    }

    fun resumeTimer(instanceId: String) {
        val nowMs = clockMs()
        _timers.value = _timers.value.map { timer ->
            if (timer.instanceId != instanceId || timer.status != TimerStatus.Paused) {
                timer
            } else if (timer.remainingSeconds <= 0) {
                timer.copy(status = TimerStatus.Done, endsAtMs = null, remainingSeconds = 0)
            } else {
                timer.copy(
                    status = TimerStatus.Running,
                    endsAtMs = nowMs + timer.remainingSeconds * 1000L,
                )
            }
        }
    }

    fun addMinute(instanceId: String) {
        val nowMs = clockMs()
        _timers.value = _timers.value.map { timer ->
            if (timer.instanceId != instanceId) {
                timer
            } else {
                val synced = syncFromClock(timer, nowMs)
                val nextRemaining = synced.remainingSeconds + 60
                when (synced.status) {
                    TimerStatus.Running -> synced.copy(
                        remainingSeconds = nextRemaining,
                        endsAtMs = nowMs + nextRemaining * 1000L,
                    )
                    TimerStatus.Paused, TimerStatus.Done -> synced.copy(
                        remainingSeconds = nextRemaining,
                        status = if (synced.status == TimerStatus.Done) TimerStatus.Running else TimerStatus.Paused,
                        endsAtMs = if (synced.status == TimerStatus.Done) nowMs + nextRemaining * 1000L else null,
                    )
                }
            }
        }
    }

    fun resetTimer(instanceId: String) {
        _timers.value = _timers.value.map { timer ->
            if (timer.instanceId != instanceId) {
                timer
            } else {
                timer.copy(
                    remainingSeconds = timer.totalSeconds,
                    endsAtMs = null,
                    status = TimerStatus.Paused,
                )
            }
        }
    }

    fun dismissTimer(instanceId: String) {
        _timers.value = _timers.value.filterNot { it.instanceId == instanceId }
    }

    fun dismissAll() {
        _timers.value = emptyList()
    }

    /**
     * Advances all running timers against the current clock and returns any timers
     * that transitioned into [TimerStatus.Done] during this tick.
     */
    fun tick(): List<ActiveCookingTimer> {
        val nowMs = clockMs()
        val newlyCompleted = mutableListOf<ActiveCookingTimer>()
        _timers.value = _timers.value.map { timer ->
            if (timer.status != TimerStatus.Running) {
                timer
            } else {
                val updated = syncFromClock(timer, nowMs)
                if (updated.status == TimerStatus.Done) {
                    newlyCompleted += updated
                }
                updated
            }
        }
        return newlyCompleted
    }

    private fun syncFromClock(timer: ActiveCookingTimer, nowMs: Long): ActiveCookingTimer {
        val endsAt = timer.endsAtMs ?: return timer
        if (timer.status != TimerStatus.Running) return timer
        val remainingMs = endsAt - nowMs
        val nextRemaining = if (remainingMs <= 0L) 0 else ceil(remainingMs / 1000.0).toInt()
        return if (nextRemaining == 0) {
            timer.copy(
                remainingSeconds = 0,
                endsAtMs = null,
                status = TimerStatus.Done,
            )
        } else {
            timer.copy(remainingSeconds = nextRemaining)
        }
    }
}

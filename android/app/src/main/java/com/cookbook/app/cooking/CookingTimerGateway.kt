package com.cookbook.app.cooking

import kotlinx.coroutines.flow.StateFlow

interface CookingTimerGateway {
    val timers: StateFlow<List<ActiveCookingTimer>>

    fun startTimer(stepNumber: Int, spec: StepTimerSpec)
    fun pauseTimer(instanceId: String)
    fun resumeTimer(instanceId: String)
    fun addMinute(instanceId: String)
    fun resetTimer(instanceId: String)
    fun dismissTimer(instanceId: String)
}

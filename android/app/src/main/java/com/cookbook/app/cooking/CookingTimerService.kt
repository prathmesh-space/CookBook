package com.cookbook.app.cooking

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.cookbook.app.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class ServiceCookingTimerGateway(
    private val context: Context,
) : CookingTimerGateway {
    override val timers: StateFlow<List<ActiveCookingTimer>>
        get() = CookingTimerService.engine.timers

    override fun startTimer(stepNumber: Int, spec: StepTimerSpec) {
        CookingTimerService.engine.startTimer(stepNumber, spec)
        ensureServiceRunning()
    }

    override fun pauseTimer(instanceId: String) {
        CookingTimerService.engine.pauseTimer(instanceId)
        notifyServiceUpdate()
    }

    override fun resumeTimer(instanceId: String) {
        CookingTimerService.engine.resumeTimer(instanceId)
        ensureServiceRunning()
    }

    override fun addMinute(instanceId: String) {
        CookingTimerService.engine.addMinute(instanceId)
        ensureServiceRunning()
    }

    override fun resetTimer(instanceId: String) {
        CookingTimerService.engine.resetTimer(instanceId)
        notifyServiceUpdate()
    }

    override fun dismissTimer(instanceId: String) {
        CookingTimerService.engine.dismissTimer(instanceId)
        notifyServiceUpdate()
    }

    private fun ensureServiceRunning() {
        val intent = Intent(context, CookingTimerService::class.java).apply {
            action = CookingTimerService.ACTION_SYNC
        }
        ContextCompat.startForegroundService(context, intent)
    }

    private fun notifyServiceUpdate() {
        val intent = Intent(context, CookingTimerService::class.java).apply {
            action = CookingTimerService.ACTION_SYNC
        }
        if (CookingTimerService.engine.timers.value.isNotEmpty()) {
            ContextCompat.startForegroundService(context, intent)
        } else {
            context.startService(intent)
        }
    }
}

class CookingTimerService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var tickerJob: Job? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureNotificationChannels()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PAUSE -> intent.getStringExtra(EXTRA_TIMER_ID)?.let { engine.pauseTimer(it) }
            ACTION_RESUME -> intent.getStringExtra(EXTRA_TIMER_ID)?.let { engine.resumeTimer(it) }
            ACTION_ADD_MINUTE -> intent.getStringExtra(EXTRA_TIMER_ID)?.let { engine.addMinute(it) }
            ACTION_DISMISS -> intent.getStringExtra(EXTRA_TIMER_ID)?.let { engine.dismissTimer(it) }
            ACTION_DISMISS_ALL -> engine.dismissAll()
        }

        val currentTimers = engine.timers.value
        if (currentTimers.isEmpty()) {
            stopTicker()
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        val notification = buildOngoingNotification(currentTimers)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceCompat.startForeground(
                this,
                ONGOING_NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
            )
        } else {
            startForeground(ONGOING_NOTIFICATION_ID, notification)
        }

        startTickerIfNeeded()
        return START_STICKY
    }

    override fun onDestroy() {
        stopTicker()
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun startTickerIfNeeded() {
        if (tickerJob?.isActive == true) return
        tickerJob = serviceScope.launch {
            while (isActive) {
                delay(1000L)
                val completed = engine.tick()
                if (completed.isNotEmpty()) {
                    playCompletionChime()
                    postCompletionAlert(completed)
                }

                val active = engine.timers.value
                if (active.isEmpty()) {
                    ServiceCompat.stopForeground(
                        this@CookingTimerService,
                        ServiceCompat.STOP_FOREGROUND_REMOVE,
                    )
                    stopSelf()
                    break
                } else {
                    val manager = getSystemService(NotificationManager::class.java)
                    manager?.notify(ONGOING_NOTIFICATION_ID, buildOngoingNotification(active))
                }
            }
        }
    }

    private fun stopTicker() {
        tickerJob?.cancel()
        tickerJob = null
    }

    private fun ensureNotificationChannels() {
        val manager = getSystemService(NotificationManager::class.java) ?: return

        val ongoingChannel = NotificationChannel(
            CHANNEL_ONGOING,
            "Active Step Timers",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Persistent countdown for active Cooking Mode step timers."
            setShowBadge(false)
        }

        val alertSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val alertChannel = NotificationChannel(
            CHANNEL_ALERT,
            "Step Timer Alerts",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "Alerts and chime when a Cooking Mode step timer finishes."
            enableVibration(true)
            setSound(
                alertSoundUri,
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build(),
            )
        }

        manager.createNotificationChannel(ongoingChannel)
        manager.createNotificationChannel(alertChannel)
    }

    private fun buildOngoingNotification(timers: List<ActiveCookingTimer>): Notification {
        val primary = timers.first()
        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val title = if (timers.size == 1) {
            "Step ${primary.stepNumber} • ${primary.label}"
        } else {
            "${timers.size} Step Timers • Step ${primary.stepNumber}"
        }
        val statusText = when (primary.status) {
            TimerStatus.Running -> formatTimerClock(primary.remainingSeconds)
            TimerStatus.Paused -> "${formatTimerClock(primary.remainingSeconds)} (Paused)"
            TimerStatus.Done -> "Timer Done!"
        }
        val details = timers.joinToString("  |  ") { timer ->
            val clock = if (timer.status == TimerStatus.Done) {
                "Done"
            } else {
                formatTimerClock(timer.remainingSeconds)
            }
            "S${timer.stepNumber}: $clock"
        }

        val builder = NotificationCompat.Builder(this, CHANNEL_ONGOING)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(statusText)
            .setStyle(NotificationCompat.BigTextStyle().bigText(details))
            .setContentIntent(openAppIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_ALARM)

        if (primary.status == TimerStatus.Running) {
            builder.addAction(
                0,
                "Pause",
                serviceActionPendingIntent(ACTION_PAUSE, primary.instanceId, 1),
            )
        } else if (primary.status == TimerStatus.Paused) {
            builder.addAction(
                0,
                "Resume",
                serviceActionPendingIntent(ACTION_RESUME, primary.instanceId, 2),
            )
        }

        builder.addAction(
            0,
            "+1m",
            serviceActionPendingIntent(ACTION_ADD_MINUTE, primary.instanceId, 3),
        )
        builder.addAction(
            0,
            "Dismiss",
            serviceActionPendingIntent(ACTION_DISMISS, primary.instanceId, 4),
        )

        return builder.build()
    }

    private fun postCompletionAlert(completed: List<ActiveCookingTimer>) {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val label = completed.joinToString(", ") { "Step ${it.stepNumber} (${it.label})" }
        val openAppIntent = PendingIntent.getActivity(
            this,
            10,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val alert = NotificationCompat.Builder(this, CHANNEL_ALERT)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Step Timer Done!")
            .setContentText(label)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(openAppIntent)
            .build()

        manager.notify(ALERT_NOTIFICATION_ID, alert)
    }

    private fun playCompletionChime() {
        try {
            val tone = ToneGenerator(AudioManager.STREAM_ALARM, 90)
            tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 600)
            serviceScope.launch {
                delay(700L)
                tone.release()
            }
        } catch (_: Throwable) {
            // Ignore audio hardware failures on restricted devices.
        }
    }

    private fun serviceActionPendingIntent(
        action: String,
        timerId: String,
        requestCode: Int,
    ): PendingIntent {
        val intent = Intent(this, CookingTimerService::class.java).apply {
            this.action = action
            putExtra(EXTRA_TIMER_ID, timerId)
        }
        return PendingIntent.getService(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    companion object {
        val engine: CookingTimerEngine = CookingTimerEngine()

        const val ACTION_SYNC = "com.cookbook.app.cooking.ACTION_SYNC"
        const val ACTION_PAUSE = "com.cookbook.app.cooking.ACTION_PAUSE"
        const val ACTION_RESUME = "com.cookbook.app.cooking.ACTION_RESUME"
        const val ACTION_ADD_MINUTE = "com.cookbook.app.cooking.ACTION_ADD_MINUTE"
        const val ACTION_DISMISS = "com.cookbook.app.cooking.ACTION_DISMISS"
        const val ACTION_DISMISS_ALL = "com.cookbook.app.cooking.ACTION_DISMISS_ALL"
        const val EXTRA_TIMER_ID = "timer_id"

        private const val CHANNEL_ONGOING = "cooking_timers_ongoing"
        private const val CHANNEL_ALERT = "cooking_timers_alert"
        private const val ONGOING_NOTIFICATION_ID = 5401
        private const val ALERT_NOTIFICATION_ID = 5402
    }
}

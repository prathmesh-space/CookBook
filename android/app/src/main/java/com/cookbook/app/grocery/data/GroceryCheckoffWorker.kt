package com.cookbook.app.grocery.data

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.cookbook.app.CookBookApplication

class GroceryCheckoffWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val app = applicationContext as? CookBookApplication
            ?: return Result.failure()
        val result = app.container.groceryOutboxProcessor.processPendingCheckoffs()
        return if (result.retryCount > 0) Result.retry() else Result.success()
    }

    companion object {
        private const val UNIQUE_WORK_NAME = "grocery_checkoff_outbox_sync"

        fun enqueue(context: Context) {
            val request = OneTimeWorkRequestBuilder<GroceryCheckoffWorker>()
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build(),
                )
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                request,
            )
        }
    }
}

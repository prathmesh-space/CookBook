package com.cookbook.app.di

import android.content.Context
import coil3.ImageLoader
import coil3.disk.DiskCache
import coil3.disk.directory
import coil3.memory.MemoryCache
import coil3.network.ktor3.KtorNetworkFetcherFactory
import com.cookbook.app.BuildConfig
import com.cookbook.app.auth.AndroidKeystoreCipher
import com.cookbook.app.auth.AuthGateway
import com.cookbook.app.auth.AuthStateController
import com.cookbook.app.auth.EncryptedSessionStore
import com.cookbook.app.auth.SharedPreferencesByteStorage
import com.cookbook.app.auth.SupabaseAuthGateway
import com.cookbook.app.data.local.CookBookDatabase
import com.cookbook.app.navigation.CookBookNavStateHolder
import com.cookbook.app.network.CookBookHttpClientFactory
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp

class AppContainer(context: Context) {
    private val appContext = context.applicationContext

    val sessionStore: EncryptedSessionStore = EncryptedSessionStore(
        storage = SharedPreferencesByteStorage(appContext),
        cipher = AndroidKeystoreCipher(),
    )

    val authGateway: AuthGateway = SupabaseAuthGateway(
        supabaseUrl = BuildConfig.SUPABASE_URL,
        supabaseAnonKey = BuildConfig.SUPABASE_ANON_KEY,
        sessionStore = sessionStore,
    )

    val authController: AuthStateController = AuthStateController(authGateway)

    val navStateHolder: CookBookNavStateHolder = CookBookNavStateHolder()

    val httpClient: HttpClient = CookBookHttpClientFactory.create(
        engine = OkHttp.create(),
        baseUrl = BuildConfig.COOKBOOK_API_BASE_URL,
        tokenProvider = authController,
        onSessionExpired = { authController.onSessionExpired() },
    )

    val database: CookBookDatabase = CookBookDatabase.create(appContext)

    val imageLoader: ImageLoader = ImageLoader.Builder(appContext)
        .components {
            add(KtorNetworkFetcherFactory(httpClient))
        }
        .memoryCache {
            MemoryCache.Builder()
                .maxSizePercent(appContext, 0.15)
                .build()
        }
        .diskCache {
            DiskCache.Builder()
                .directory(appContext.cacheDir.resolve("image_cache"))
                .maxSizeBytes(50L * 1024L * 1024L)
                .build()
        }
        .build()
}

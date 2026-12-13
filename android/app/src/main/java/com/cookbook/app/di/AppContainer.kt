package com.cookbook.app.di

import android.content.Context
import coil3.ImageLoader
import coil3.disk.DiskCache
import coil3.disk.directory
import coil3.memory.MemoryCache
import coil3.network.ktor3.KtorNetworkFetcherFactory
import com.cookbook.app.BuildConfig
import com.cookbook.app.aichef.data.AiChefRepository
import com.cookbook.app.aichef.data.HttpAiChefRepository
import com.cookbook.app.auth.AndroidKeystoreCipher
import com.cookbook.app.auth.AuthGateway
import com.cookbook.app.auth.AuthStateController
import com.cookbook.app.auth.EncryptedSessionStore
import com.cookbook.app.auth.SharedPreferencesByteStorage
import com.cookbook.app.auth.SupabaseAuthGateway
import com.cookbook.app.cookbook.data.CookbookApiClient
import com.cookbook.app.cookbook.data.CookbookRepository
import com.cookbook.app.cookbook.data.local.RoomCookbookLocalStore
import com.cookbook.app.cookbook.media.AndroidCoverImageProcessor
import com.cookbook.app.cooking.CookingTimerGateway
import com.cookbook.app.cooking.ServiceCookingTimerGateway
import com.cookbook.app.data.local.CookBookDatabase
import com.cookbook.app.data.remote.CatalogRepository
import com.cookbook.app.data.remote.HomeRepository
import com.cookbook.app.data.remote.HttpCatalogRepository
import com.cookbook.app.data.remote.HttpHomeRepository
import com.cookbook.app.feed.data.FeedRepository
import com.cookbook.app.feed.data.HttpFeedRepository
import com.cookbook.app.grocery.data.GroceryApi
import com.cookbook.app.grocery.data.GroceryCheckoffWorker
import com.cookbook.app.grocery.data.GroceryOutboxProcessor
import com.cookbook.app.grocery.data.GroceryOutboxScheduler
import com.cookbook.app.grocery.data.GroceryRepository
import com.cookbook.app.grocery.data.RoomGroceryLocalStore
import com.cookbook.app.health.data.HealthApi
import com.cookbook.app.health.data.HealthRepository
import com.cookbook.app.health.data.RoomHealthLocalStore
import com.cookbook.app.navigation.CookBookNavStateHolder
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.planner.data.PlannerApi
import com.cookbook.app.planner.data.PlannerRepository
import com.cookbook.app.planner.data.RoomPlannerLocalStore
import com.cookbook.app.profile.data.HttpProfileRepository
import com.cookbook.app.profile.data.ProfileRepository
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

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

    val database: CookBookDatabase = CookBookDatabase.create(appContext)

    val authController: AuthStateController = AuthStateController(
        authGateway = authGateway,
        onClearLocalCache = {
            withContext(Dispatchers.IO) {
                database.clearAllTables()
            }
        },
    )

    val navStateHolder: CookBookNavStateHolder = CookBookNavStateHolder()

    val httpClient: HttpClient = CookBookHttpClientFactory.create(
        engine = OkHttp.create(),
        baseUrl = BuildConfig.COOKBOOK_API_BASE_URL,
        tokenProvider = authController,
        onSessionExpired = { authController.onSessionExpired() },
    )

    val plannerLocalStore by lazy { RoomPlannerLocalStore(database.plannerDao()) }
    val plannerRepository by lazy {
        PlannerRepository(
            localStore = plannerLocalStore,
            api = PlannerApi(httpClient),
        )
    }

    val healthRepository by lazy {
        HealthRepository(
            localStore = RoomHealthLocalStore(database.healthDao()),
            plannerLocalStore = plannerLocalStore,
            api = HealthApi(httpClient),
        )
    }

    private val groceryLocalStore by lazy { RoomGroceryLocalStore(database.groceryDao()) }
    private val groceryApi by lazy { GroceryApi(httpClient) }

    val groceryOutboxProcessor by lazy {
        GroceryOutboxProcessor(
            localStore = groceryLocalStore,
            api = groceryApi,
        )
    }

    val groceryRepository by lazy {
        GroceryRepository(
            localStore = groceryLocalStore,
            api = groceryApi,
            outboxScheduler = GroceryOutboxScheduler {
                GroceryCheckoffWorker.enqueue(appContext)
            },
        )
    }

    private val coverImageProcessor by lazy { AndroidCoverImageProcessor(appContext) }
    private val cookbookLocalStore by lazy { RoomCookbookLocalStore(database.cookbookDao()) }
    val cookbookRepository by lazy {
        CookbookRepository(
            api = CookbookApiClient(httpClient),
            localStore = cookbookLocalStore,
            coverImageProcessor = coverImageProcessor,
        )
    }

    val cookingTimerGateway: CookingTimerGateway by lazy {
        ServiceCookingTimerGateway(appContext)
    }

    val catalogRepository: CatalogRepository by lazy {
        HttpCatalogRepository(httpClient)
    }

    val homeRepository: HomeRepository by lazy {
        HttpHomeRepository(httpClient, catalogRepository)
    }

    val aiChefRepository: AiChefRepository by lazy {
        HttpAiChefRepository(httpClient)
    }

    val feedRepository: FeedRepository by lazy {
        HttpFeedRepository(httpClient)
    }

    val profileRepository: ProfileRepository by lazy {
        HttpProfileRepository(httpClient, coverImageProcessor)
    }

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

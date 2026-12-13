# Attributes needed for R8 full mode (generics, annotations, nested classes)
-keepattributes *Annotation*, InnerClasses, Signature, EnclosingMethod

# Keep kotlinx.serialization serializers & @Serializable models across all feature packages
-dontnote kotlinx.serialization.SerializationKt
-keep,includedescriptorclasses class com.cookbook.app.**$$serializer { *; }
-keep @kotlinx.serialization.Serializable class com.cookbook.app.** { *; }
-keepclassmembers class com.cookbook.app.** {
    *** Companion;
}
-keepclasseswithmembers class com.cookbook.app.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Ktor & OkHttp
-dontwarn io.ktor.**
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.slf4j.**
-keep class * implements io.ktor.client.HttpClientEngineContainer { *; }

# Supabase-kt reflection & serialization
-dontwarn io.github.jan.supabase.**
-keep class io.github.jan.supabase.** { *; }

# Room
-keep class * extends androidx.room.RoomDatabase { *; }
-dontwarn androidx.room.**

# Coil 3 (ServiceLoader targets & Ktor fetcher)
-dontwarn coil3.**
-keep class * implements coil3.util.FetcherServiceLoaderTarget { *; }
-keep class * implements coil3.util.DecoderServiceLoaderTarget { *; }

# WorkManager workers instantiated via reflection
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

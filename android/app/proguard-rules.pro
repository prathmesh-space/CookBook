# Keep kotlinx.serialization serializers & @Serializable models
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.SerializationKt
-keep,includedescriptorclasses class com.cookbook.app.**$$serializer { *; }
-keepclassmembers class com.cookbook.app.** {
    *** Companion;
}
-keepclasseswithmembers class com.cookbook.app.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Ktor & OkHttp
-dontwarn io.ktor.**
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.slf4j.**

# Supabase-kt reflection & serialization
-dontwarn io.github.jan.supabase.**
-keep class io.github.jan.supabase.** { *; }

# Room
-keep class * extends androidx.room.RoomDatabase
-dontwarn androidx.room.**

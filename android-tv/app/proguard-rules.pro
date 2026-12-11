# Kotlinx serialization
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class ee.soojus.tv.**$$serializer { *; }
-keepclassmembers class ee.soojus.tv.** {
    *** Companion;
}
-keepclasseswithmembers class ee.soojus.tv.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# OkHttp valikulised sõltuvused
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

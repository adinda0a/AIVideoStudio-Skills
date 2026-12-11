# kotlinx.serialization keeps generated serializers.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class ai.aivideostudio.skills.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class ai.aivideostudio.skills.**$$serializer { *; }
-keepclassmembers class ai.aivideostudio.skills.** {
    *** Companion;
}

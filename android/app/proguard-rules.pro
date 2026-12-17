# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# ─── KMG Bibliothèque ────────────────────────────────────────────────────────────────
# Numéros de ligne gardés : rapports de plantage lisibles dans la Play Console.
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Pont JavaScript ↔ Android de la WebView (Capacitor).
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Plugin maison (anti-capture d'écran pendant la lecture).
-keep class app.lovable.d11bc5d4512e4b5f9f8a79e7ee7ad869.** { *; }

# Plugins Capacitor sans règles fournies : gardés entiers (appelés par réflexion).
-keep class com.capacitorjs.plugins.** { *; }
-keep class ee.forgr.nativepurchases.** { *; }
-keep class com.android.billingclient.** { *; }
-dontwarn com.android.billingclient.**

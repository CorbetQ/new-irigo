# WorkManager instantiates its generated Room database through reflection at startup.
-keep class androidx.work.impl.WorkDatabase_Impl { <init>(); }

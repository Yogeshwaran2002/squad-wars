package com.squadwars.android

import android.app.Application
import com.google.firebase.FirebaseApp

class SquadWarsApp : Application() {
    override fun onCreate() {
        super.onCreate()
        FirebaseApp.initializeApp(this)
    }
}

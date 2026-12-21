package com.squadwars.android

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity

/**
 * Android launcher replacement (optional — user must set manually in Settings).
 * When active, this is the home screen. Tapping the Squad Wars icon
 * re-enters the game without going through MainActivity every time.
 */
class HomeActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // No own UI — immediately bounce into the game shell
        openGame()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openGame()
    }

    private fun openGame() {
        startActivity(Intent(this, MainActivity::class.java))
    }

    companion object {
        /** Prompt the user to set Squad Wars as their launcher. */
        fun promptSetAsHome(context: Context) {
            val intent = Intent(android.provider.Settings.ACTION_HOME_SETTINGS)
            context.startActivity(intent)
        }
    }
}

package com.squadwars.android

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.*
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Entry point. Fetches the game URL from the backend then hands off to GameActivity.
 * Uses a plain coroutine — no Retrofit, no extra deps, keeps the APK lean.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var progress: ProgressBar
    private lateinit var statusText: TextView
    private val scope = MainScope()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        progress = findViewById(R.id.progress)
        statusText = findViewById(R.id.statusText)

        fetchGameUrl()
    }

    private fun fetchGameUrl() {
        scope.launch {
            try {
                statusText.text = getString(R.string.loading)
                progress.visibility = View.VISIBLE

                val deviceId = DeviceId.get(this@MainActivity)
                val response = withContext(Dispatchers.IO) {
                    postJson(
                        "${BuildConfig.BACKEND_URL}/api/game/launcher",
                        JSONObject().apply {
                            put("device_id", deviceId)
                            put("app_version", BuildConfig.VERSION_NAME)
                            put("platform", "android")
                        }
                    )
                }

                val gameUrl = response.getString("game_url")
                launchGame(gameUrl)

            } catch (e: Exception) {
                progress.visibility = View.GONE
                statusText.text = getString(R.string.error_retry)
                statusText.visibility = View.VISIBLE
                statusText.setOnClickListener { fetchGameUrl() }
            }
        }
    }

    private fun launchGame(url: String) {
        startActivity(
            Intent(this, GameActivity::class.java)
                .putExtra(GameActivity.EXTRA_URL, url)
        )
        finish()
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.cancel()
    }
}

private fun postJson(urlStr: String, body: JSONObject): JSONObject {
    val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Accept", "application/json")
        doOutput = true
        connectTimeout = 10_000
        readTimeout = 10_000
    }
    conn.outputStream.use { it.write(body.toString().toByteArray()) }
    val text = conn.inputStream.use { it.bufferedReader().readText() }
    conn.disconnect()
    return JSONObject(text)
}

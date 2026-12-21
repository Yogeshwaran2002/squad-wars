package com.squadwars.android

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.*
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Full-screen WebView container for the game.
 * Receives the game URL as an Intent extra.
 * Passes device_id + auth token to the JS game via URL params.
 */
class GameActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_URL = "url"
    }

    private lateinit var webView: WebView
    private lateinit var progress: ProgressBar
    private lateinit var errorView: TextView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Full-screen immersive
        window.insetsController?.apply {
            hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
            systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        webView = WebView(this).apply {
            setBackgroundColor(0xFF000000.toInt())
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false          // no local file access
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                userAgentString = "$userAgentString SquadWars/1.0"
            }
            webViewClient = GameWebViewClient()
            webChromeClient = GameChromeClient()

            // JS bridge: Android → JS (one-way, safe — no JS→Android eval)
            addJavascriptInterface(AndroidBridge(), "AndroidBridge")
        }

        progress = ProgressBar(this)
        errorView = TextView(this).apply {
            text = getString(R.string.game_load_error)
            setTextColor(0xFFFFFFFF.toInt())
            setBackgroundColor(0xFF000000.toInt())
            textSize = 18f
            gravity = android.view.Gravity.CENTER
            visibility = View.GONE
            setOnClickListener { reloadGame() }
        }

        val container = FrameLayout(this).apply {
            setBackgroundColor(0xFF000000.toInt())
            addView(webView, FrameLayout.LayoutParams(-1, -1))
            addView(errorView, FrameLayout.LayoutParams(-1, -1))
            addView(progress, FrameLayout.LayoutParams(-2, -2, android.view.Gravity.CENTER))
        }
        setContentView(container)

        val url = intent.getStringExtra(EXTRA_URL) ?: run { finish(); return }
        webView.loadUrl(url)
    }

    private fun reloadGame() {
        errorView.visibility = View.GONE
        progress.visibility = View.VISIBLE
        webView.reload()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
    }

    override fun onDestroy() {
        super.onDestroy()
        webView.destroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Let the JS game handle back (e.g. pause menu), don't pop the activity
        webView.evaluateJavascript("window.onAndroidBack && window.onAndroidBack()", null)
    }

    // ── WebViewClient ──────────────────────────────────────────────────────────

    inner class GameWebViewClient : WebViewClient() {
        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
            progress.visibility = View.VISIBLE
            errorView.visibility = View.GONE
        }

        override fun onPageFinished(view: WebView, url: String) {
            progress.visibility = View.GONE
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) {
                progress.visibility = View.GONE
                errorView.visibility = View.VISIBLE
            }
        }

        // Block navigation away from the game domain
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val host = request.url.host ?: return true
            return !host.endsWith("squadwars.in")
        }
    }

    // ── ChromeClient (permissions) ─────────────────────────────────────────────

    inner class GameChromeClient : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest) {
            // Grant camera + audio — required for AR
            request.grant(request.resources)
        }
    }

    // ── JS Bridge (Android → JS, read-only) ───────────────────────────────────

    inner class AndroidBridge {
        @JavascriptInterface
        fun getDeviceId(): String = DeviceId.get(this@GameActivity)

        @JavascriptInterface
        fun getBackendUrl(): String = BuildConfig.BACKEND_URL

        @JavascriptInterface
        fun vibrate(ms: Int) {
            val v = getSystemService(VIBRATOR_SERVICE) as android.os.Vibrator
            @Suppress("DEPRECATION")
            v.vibrate(ms.toLong())
        }
    }
}

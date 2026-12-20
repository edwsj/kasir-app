package io.github.edwsj.kasirfnb

import android.os.Bundle
import android.view.WindowManager
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.getcapacitor.BridgeActivity
import com.getcapacitor.WebViewListener

class MainActivity : BridgeActivity() {
    private var pageReady = false

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen().setKeepOnScreenCondition { !pageReady }
        registerPlugin(BluetoothClassicPlugin::class.java)
        registerPlugin(AppFilesPlugin::class.java)
        super.onCreate(savedInstanceState)

        // Layar kasir tidak boleh mati selama aplikasi tampil.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val bridge = bridge
        if (bridge == null) {
            pageReady = true // HP tanpa WebView; Capacitor menampilkan pesannya sendiri
            return
        }
        bridge.webView.setBackgroundColor(ContextCompat.getColor(this, R.color.app_bg))
        bridge.addWebViewListener(
            object : WebViewListener() {
                override fun onPageLoaded(webView: WebView) {
                    pageReady = true
                }
            },
        )
    }
}

package io.github.edwsj.kasirfnb

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import kotlin.concurrent.thread

/**
 * Mengeluarkan file dari aplikasi. WebView tidak bisa mengunduh blob:, jadi isi file ditulis dulu ke
 * cache, lalu dibagikan (plugin Share) atau disalin ke tempat yang dipilih pengguna.
 *
 * Isi file sengaja tidak ikut di [save]: Android menyimpan parameternya saat aplikasi ke latar
 * belakang dan menutup aplikasi bila ukurannya lebih dari sekitar 1 MB.
 */
@CapacitorPlugin(name = "AppFiles")
class AppFilesPlugin : Plugin() {
    private val folder get() = File(context.cacheDir, "keluar")

    @PluginMethod
    fun prepare(call: PluginCall) {
        val file = fileFor(call) ?: return call.reject("Nama file tidak valid")
        try {
            folder.deleteRecursively() // file lama berisi data penjualan
            folder.mkdirs()
            file.writeText(call.getString("text").orEmpty())
            call.resolve(JSObject().put("uri", Uri.fromFile(file).toString()))
        } catch (e: Exception) {
            call.reject("File tidak bisa dibuat", e)
        }
    }

    @PluginMethod
    fun save(call: PluginCall) {
        val file = fileFor(call)
        if (file == null || !file.exists()) return call.reject("File belum disiapkan")
        val intent =
            Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(call.getString("mime") ?: "application/octet-stream")
                .putExtra(Intent.EXTRA_TITLE, file.name)
        startActivityForResult(call, intent, "placeChosen")
    }

    @ActivityCallback
    private fun placeChosen(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val target = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || target == null) {
            return call.resolve(JSObject().put("saved", false))
        }
        thread {
            try {
                val output = context.contentResolver.openOutputStream(target, "wt") ?: error("Tujuan tidak bisa ditulis")
                output.use { out -> fileFor(call)!!.inputStream().use { it.copyTo(out) } }
                call.resolve(JSObject().put("saved", true))
            } catch (e: Exception) {
                call.reject("File tidak bisa disimpan", e)
            }
        }
    }

    private fun fileFor(call: PluginCall): File? {
        val name = File(call.getString("name").orEmpty()).name
        return if (name.isBlank() || name == "..") null else File(folder, name)
    }
}

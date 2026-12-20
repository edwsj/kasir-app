package io.github.edwsj.kasirfnb

import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Satu sambungan serial ke printer yang sudah terbuka. Sengaja tidak memakai kelas Android supaya
 * bisa dites tanpa HP.
 *
 * @param onLost dipanggil sekali bila sambungan putus tanpa diminta
 */
class SppLink(
    private val input: InputStream,
    private val output: OutputStream,
    private val closeSocket: () -> Unit,
    private val onLost: () -> Unit,
    private val stallMillis: Long = 15_000,
) {
    private val closed = AtomicBoolean(false)

    /**
     * Membaca terus adalah satu-satunya cara cepat mengetahui printer mati: read() gagal begitu
     * sambungan putus. Isi yang dikirim printer diabaikan.
     */
    fun watch() {
        thread(name = "printer-read", isDaemon = true) {
            val buffer = ByteArray(64)
            try {
                while (input.read(buffer) >= 0) Unit
            } catch (_: IOException) {
                // ditangani di bawah
            }
            lose()
        }
    }

    /**
     * Kirim semua byte, dipotong kecil karena memori printer murah hanya beberapa ratus byte.
     * Memblokir; jangan dipanggil dari thread UI.
     */
    @Throws(IOException::class)
    fun write(bytes: ByteArray) {
        var at = 0
        while (at < bytes.size) {
            if (closed.get()) throw IOException("Sambungan sudah tertutup")
            val size = minOf(CHUNK, bytes.size - at)
            // Printer yang kehabisan kertas berhenti menerima data dan write() menunggu selamanya.
            val watchdog = timers.schedule({ lose() }, stallMillis, TimeUnit.MILLISECONDS)
            try {
                output.write(bytes, at, size)
                output.flush()
            } catch (e: IOException) {
                lose()
                throw e
            } finally {
                watchdog.cancel(false)
            }
            at += size
            if (at < bytes.size) Thread.sleep(PAUSE_MILLIS)
        }
        if (closed.get()) throw IOException("Sambungan putus saat mengirim")
    }

    /** Putuskan atas permintaan pengguna; [onLost] tidak dipanggil. */
    fun close() {
        if (closed.compareAndSet(false, true)) closeSocket()
    }

    private fun lose() {
        if (closed.compareAndSet(false, true)) {
            closeSocket()
            onLost()
        }
    }

    companion object {
        const val CHUNK = 180
        private const val PAUSE_MILLIS = 10L

        /** Dipakai bersama untuk semua batas waktu Bluetooth. */
        val timers: ScheduledExecutorService =
            Executors.newSingleThreadScheduledExecutor { task ->
                Thread(task, "printer-timer").apply { isDaemon = true }
            }
    }
}

package io.github.edwsj.kasirfnb

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.IOException
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Printer Bluetooth Classic lewat Serial Port Profile. Pasangannya di sisi web:
 * src/features/printer/bluetoothClassic.ts.
 *
 * Izin selalu diperiksa lewat [ready] sebelum menyentuh BluetoothAdapter; Lint tidak bisa melihatnya.
 */
@SuppressLint("MissingPermission")
@CapacitorPlugin(
    name = "BluetoothClassic",
    permissions = [
        Permission(
            alias = BluetoothClassicPlugin.NEARBY,
            strings = [Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN],
        ),
    ],
)
class BluetoothClassicPlugin : Plugin() {
    /** Sambung dan kirim bergiliran di sini, tidak pernah di thread UI. */
    private val worker = Executors.newSingleThreadExecutor { Thread(it, "printer-write") }

    /** Naik setiap kali ada sambungan baru atau pemutusan; percobaan lama lalu membatalkan diri. */
    private val attempt = AtomicInteger()

    @Volatile private var opening: BluetoothSocket? = null

    @Volatile private var link: SppLink? = null

    @Volatile private var linkedAddress: String? = null

    private val adapter: BluetoothAdapter?
        get() = (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

    // ---- Keadaan dan izin ----

    @PluginMethod
    fun getState(call: PluginCall) = call.resolve(state())

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        if (hasPermission()) call.resolve(state())
        else requestPermissionForAlias(NEARBY, call, "permissionAnswered")
    }

    @PermissionCallback
    private fun permissionAnswered(call: PluginCall) = call.resolve(state())

    @PluginMethod
    fun enable(call: PluginCall) {
        if (!hasPermission()) return reject(call, NO_PERMISSION)
        startActivityForResult(call, Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), "enableAnswered")
    }

    @ActivityCallback
    private fun enableAnswered(call: PluginCall?, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        call?.resolve(state())
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) =
        open(call, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))

    /** Halaman Bluetooth Android, tempat memasangkan printer baru. */
    @PluginMethod
    fun openBluetoothSettings(call: PluginCall) = open(call, Intent(Settings.ACTION_BLUETOOTH_SETTINGS))

    private fun open(call: PluginCall, intent: Intent) {
        activity.startActivity(intent)
        call.resolve()
    }

    private fun state() =
        JSObject().apply {
            put("supported", adapter != null)
            put("enabled", adapter?.isEnabled == true)
            put(
                "permission",
                when {
                    hasPermission() -> "granted"
                    // "denied" di Capacitor berarti Android tidak akan menampilkan pertanyaannya lagi.
                    getPermissionState(NEARBY) == PermissionState.DENIED -> "denied"
                    else -> "prompt"
                },
            )
            put("scanNeedsLocation", Build.VERSION.SDK_INT < Build.VERSION_CODES.S)
        }

    /** Sebelum Android 12, izin Bluetooth diberikan saat pemasangan. */
    private fun hasPermission() =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || getPermissionState(NEARBY) == PermissionState.GRANTED

    /** Adapter yang siap dipakai, atau null setelah [call] ditolak dengan sebabnya. */
    private fun ready(call: PluginCall): BluetoothAdapter? {
        val adapter = adapter
        val problem =
            when {
                adapter == null -> UNSUPPORTED
                !hasPermission() -> NO_PERMISSION
                !adapter.isEnabled -> DISABLED
                else -> return adapter
            }
        reject(call, problem)
        return null
    }

    // ---- Perangkat dan sambungan ----

    @PluginMethod
    fun listPaired(call: PluginCall) {
        val adapter = ready(call) ?: return
        val devices =
            adapter.bondedDevices.orEmpty()
                // Perangkat khusus BLE tidak punya jalur serial.
                .filter { it.type != BluetoothDevice.DEVICE_TYPE_LE }
                .map { device ->
                    JSObject().apply {
                        put("address", device.address)
                        put("name", device.name ?: device.address)
                        put("isPrinter", device.bluetoothClass?.majorDeviceClass == BluetoothClass.Device.Major.IMAGING)
                    }
                }
        call.resolve(JSObject().put("devices", JSArray(devices)))
    }

    @PluginMethod
    fun connect(call: PluginCall) {
        val address = call.getString("address").orEmpty()
        if (!BluetoothAdapter.checkBluetoothAddress(address)) return reject(call, UNREACHABLE)
        val adapter = ready(call) ?: return
        // Halaman web dimuat ulang (mis. setelah restore) tidak memutus printer.
        if (link != null && linkedAddress == address) return call.resolve()
        closeAll()
        val mine = attempt.get()
        worker.execute {
            try {
                val socket = openSocket(adapter, adapter.getRemoteDevice(address), mine)
                val fresh =
                    SppLink(
                        socket.inputStream,
                        socket.outputStream,
                        closeSocket = { socket.closeQuietly() },
                        onLost = { lost(address, mine) },
                    )
                link = fresh
                linkedAddress = address
                if (attempt.get() != mine) {
                    closeLink()
                    throw IOException("Dibatalkan")
                }
                fresh.watch()
                call.resolve()
            } catch (e: Exception) {
                reject(call, UNREACHABLE, e)
            }
        }
    }

    /** Coba sambungan aman dulu; sebagian printer murah hanya menerima yang tanpa enkripsi. */
    private fun openSocket(adapter: BluetoothAdapter, device: BluetoothDevice, mine: Int): BluetoothSocket {
        // Pencarian perangkat yang masih berjalan membuat penyambungan lambat dan sering gagal.
        runCatching { adapter.cancelDiscovery() }
        var failure: IOException? = null
        for (secure in listOf(true, false)) {
            if (attempt.get() != mine) throw IOException("Dibatalkan")
            val socket =
                if (secure) device.createRfcommSocketToServiceRecord(SPP)
                else device.createInsecureRfcommSocketToServiceRecord(SPP)
            val timedOut = AtomicBoolean(false)
            val timer =
                SppLink.timers.schedule(
                    {
                        timedOut.set(true)
                        socket.closeQuietly()
                    },
                    CONNECT_SECONDS,
                    TimeUnit.SECONDS,
                )
            opening = socket
            try {
                socket.connect()
                return socket
            } catch (e: IOException) {
                socket.closeQuietly()
                failure = e
                if (timedOut.get()) break // printer mati atau jauh; cara kedua hanya menambah tunggu
            } finally {
                timer.cancel(false)
                opening = null
            }
        }
        throw failure ?: IOException("Tidak tersambung")
    }

    @PluginMethod
    fun write(call: PluginCall) {
        val bytes = Base64.decode(call.getString("data").orEmpty(), Base64.DEFAULT)
        worker.execute {
            try {
                val link = link ?: throw IOException("Belum tersambung")
                link.write(bytes)
                call.resolve()
            } catch (e: Exception) {
                reject(call, UNREACHABLE, e)
            }
        }
    }

    @PluginMethod
    fun disconnect(call: PluginCall) {
        closeAll()
        call.resolve()
    }

    private fun lost(address: String, mine: Int) {
        if (attempt.get() != mine) return
        closeLink()
        notifyListeners("disconnected", JSObject().put("address", address))
    }

    private fun closeLink() {
        val old = link
        link = null
        linkedAddress = null
        old?.close()
    }

    /** Putuskan, termasuk sambungan yang sedang dicoba. */
    private fun closeAll() {
        attempt.incrementAndGet()
        opening?.closeQuietly()
        closeLink()
    }

    override fun handleOnDestroy() {
        closeAll()
        worker.shutdown()
    }

    private fun BluetoothSocket.closeQuietly() {
        runCatching { close() }
    }

    private fun reject(call: PluginCall, code: String, cause: Exception? = null) =
        call.reject(cause?.message ?: code, code, cause)

    companion object {
        const val NEARBY = "nearby"
        private val SPP: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        private const val CONNECT_SECONDS = 12L

        // Kode galat; terjemahannya di src/features/printer/nativeBluetooth.ts
        private const val UNSUPPORTED = "UNSUPPORTED"
        private const val NO_PERMISSION = "NO_PERMISSION"
        private const val DISABLED = "DISABLED"
        private const val UNREACHABLE = "UNREACHABLE"
    }
}

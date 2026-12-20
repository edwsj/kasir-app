package io.github.edwsj.kasirfnb

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class SppLinkTest {
    /** Menirukan soket: read() dan write() yang macet gagal begitu soket ditutup. */
    private class FakeSocket(private val stuck: Boolean = false) {
        val received = ByteArrayOutputStream()
        val chunks = mutableListOf<Int>()
        private val closed = CountDownLatch(1)

        fun close() = closed.countDown()

        val input =
            object : InputStream() {
                override fun read(): Int {
                    closed.await()
                    throw IOException("putus")
                }

                override fun read(b: ByteArray, off: Int, len: Int) = read()
            }

        val output =
            object : OutputStream() {
                override fun write(b: Int) = error("harus lewat potongan")

                override fun write(b: ByteArray, off: Int, len: Int) {
                    if (stuck) {
                        closed.await()
                        throw IOException("putus")
                    }
                    chunks += len
                    received.write(b, off, len)
                }
            }
    }

    private val losses = AtomicInteger()
    private val lost = CountDownLatch(1)

    private fun link(socket: FakeSocket, stallMillis: Long = 5_000) =
        SppLink(
            socket.input,
            socket.output,
            socket::close,
            {
                losses.incrementAndGet()
                lost.countDown()
            },
            stallMillis,
        )

    @Test
    fun `semua byte terkirim berurutan dalam potongan kecil`() {
        val socket = FakeSocket()
        val data = ByteArray(1_000) { it.toByte() }
        link(socket).write(data)
        assertArrayEquals(data, socket.received.toByteArray())
        assertTrue(socket.chunks.all { it <= SppLink.CHUNK })
    }

    @Test
    fun `printer yang berhenti menerima data tidak membuat aplikasi menunggu selamanya`() {
        val link = link(FakeSocket(stuck = true), stallMillis = 100)
        assertThrows(IOException::class.java) { link.write(ByteArray(10)) }
        assertEquals(1, losses.get())
    }

    @Test
    fun `printer mati dilaporkan tepat sekali`() {
        val socket = FakeSocket()
        val link = link(socket)
        link.watch()
        socket.close()
        assertTrue(lost.await(2, TimeUnit.SECONDS))
        assertThrows(IOException::class.java) { link.write(ByteArray(10)) }
        assertEquals(1, losses.get())
    }

    @Test
    fun `memutus sendiri tidak dilaporkan sebagai gangguan`() {
        val link = link(FakeSocket())
        link.watch()
        link.close()
        Thread.sleep(100)
        assertEquals(0, losses.get())
    }
}

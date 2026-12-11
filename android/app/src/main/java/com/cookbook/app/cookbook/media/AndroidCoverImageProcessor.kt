package com.cookbook.app.cookbook.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

interface CoverImageProcessor {
    suspend fun processUri(uriString: String): Result<CompressedCoverImage>
}

class AndroidCoverImageProcessor(
    private val context: Context,
    private val compressor: CoverImageCompressor = CoverImageCompressor(),
) : CoverImageProcessor {

    override suspend fun processUri(uriString: String): Result<CompressedCoverImage> =
        withContext(Dispatchers.IO) {
            val uri = Uri.parse(uriString)
            val bounds = readImageBounds(uri)
                ?: return@withContext Result.failure(
                    IllegalArgumentException("Could not read selected image."),
                )

            compressor.compress(
                sourceWidth = bounds.width,
                sourceHeight = bounds.height,
                decodeAndScale = { sampleSize, targetWidth, targetHeight ->
                    decodeSampledBitmap(uri, sampleSize, targetWidth, targetHeight)
                },
                encodeJpeg = { bitmap, quality ->
                    ByteArrayOutputStream().use { out ->
                        bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
                        out.toByteArray()
                    }
                },
                resizeBitmap = { bitmap, width, height ->
                    Bitmap.createScaledBitmap(bitmap, width, height, true)
                },
                recycleBitmap = { bitmap ->
                    if (!bitmap.isRecycled) {
                        bitmap.recycle()
                    }
                },
            )
        }

    private fun readImageBounds(uri: Uri): ImageDimensions? {
        val options = BitmapFactory.Options().apply {
            inJustDecodeBounds = true
        }
        context.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, options)
        } ?: return null
        if (options.outWidth <= 0 || options.outHeight <= 0) return null
        return ImageDimensions(options.outWidth, options.outHeight)
    }

    private fun decodeSampledBitmap(
        uri: Uri,
        sampleSize: Int,
        targetWidth: Int,
        targetHeight: Int,
    ): Bitmap? {
        val options = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.RGB_565
        }
        val sampled = context.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, options)
        } ?: return null

        if (sampled.width == targetWidth && sampled.height == targetHeight) {
            return sampled
        }
        val scaled = Bitmap.createScaledBitmap(sampled, targetWidth, targetHeight, true)
        if (scaled !== sampled && !sampled.isRecycled) {
            sampled.recycle()
        }
        return scaled
    }
}

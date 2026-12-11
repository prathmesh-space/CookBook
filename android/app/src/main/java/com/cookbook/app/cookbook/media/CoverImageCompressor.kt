package com.cookbook.app.cookbook.media

import kotlin.math.max
import kotlin.math.roundToInt

data class ImageDimensions(
    val width: Int,
    val height: Int,
)

data class CompressedCoverImage(
    val bytes: ByteArray,
    val fileName: String,
    val contentType: String,
    val width: Int,
    val height: Int,
)

object ImageDownscaleMath {
    fun calculateInSampleSize(
        sourceWidth: Int,
        sourceHeight: Int,
        maxDimensionPx: Int,
    ): Int {
        if (sourceWidth <= 0 || sourceHeight <= 0 || maxDimensionPx <= 0) return 1
        var sampleSize = 1
        val maxSide = max(sourceWidth, sourceHeight)
        while ((maxSide / (sampleSize * 2)) >= maxDimensionPx) {
            sampleSize *= 2
        }
        return sampleSize
    }

    fun calculateTargetDimensions(
        sourceWidth: Int,
        sourceHeight: Int,
        maxDimensionPx: Int,
    ): ImageDimensions {
        if (sourceWidth <= 0 || sourceHeight <= 0) {
            return ImageDimensions(width = 1, height = 1)
        }
        val maxSide = max(sourceWidth, sourceHeight)
        if (maxSide <= maxDimensionPx) {
            return ImageDimensions(width = sourceWidth, height = sourceHeight)
        }
        val scale = maxDimensionPx.toDouble() / maxSide.toDouble()
        return ImageDimensions(
            width = max(1, (sourceWidth * scale).roundToInt()),
            height = max(1, (sourceHeight * scale).roundToInt()),
        )
    }
}

class CoverImageCompressor(
    private val maxDimensionPx: Int = DEFAULT_MAX_DIMENSION_PX,
    private val maxBytes: Int = DEFAULT_MAX_UPLOAD_BYTES,
    private val qualitySteps: List<Int> = listOf(85, 75, 65, 55, 45),
) {
    fun <T : Any> compress(
        sourceWidth: Int,
        sourceHeight: Int,
        decodeAndScale: (sampleSize: Int, targetWidth: Int, targetHeight: Int) -> T?,
        encodeJpeg: (bitmap: T, quality: Int) -> ByteArray,
        resizeBitmap: (bitmap: T, width: Int, height: Int) -> T,
        recycleBitmap: (bitmap: T) -> Unit,
    ): Result<CompressedCoverImage> {
        if (sourceWidth <= 0 || sourceHeight <= 0) {
            return Result.failure(IllegalArgumentException("Unable to read image dimensions."))
        }

        val sampleSize = ImageDownscaleMath.calculateInSampleSize(
            sourceWidth = sourceWidth,
            sourceHeight = sourceHeight,
            maxDimensionPx = maxDimensionPx,
        )
        var target = ImageDownscaleMath.calculateTargetDimensions(
            sourceWidth = sourceWidth,
            sourceHeight = sourceHeight,
            maxDimensionPx = maxDimensionPx,
        )

        var currentBitmap = decodeAndScale(sampleSize, target.width, target.height)
            ?: return Result.failure(IllegalStateException("Unable to decode selected image."))

        try {
            repeat(MAX_DIMENSION_RETRIES) {
                for (quality in qualitySteps) {
                    val encoded = encodeJpeg(currentBitmap, quality)
                    if (encoded.isNotEmpty() && encoded.size <= maxBytes) {
                        return Result.success(
                            CompressedCoverImage(
                                bytes = encoded,
                                fileName = "cover.jpg",
                                contentType = "image/jpeg",
                                width = target.width,
                                height = target.height,
                            ),
                        )
                    }
                }

                val nextWidth = max(MIN_DIMENSION_PX, (target.width * 0.75).roundToInt())
                val nextHeight = max(MIN_DIMENSION_PX, (target.height * 0.75).roundToInt())
                if (nextWidth == target.width && nextHeight == target.height) {
                    return@repeat
                }
                val resized = resizeBitmap(currentBitmap, nextWidth, nextHeight)
                if (resized !== currentBitmap) {
                    recycleBitmap(currentBitmap)
                }
                currentBitmap = resized
                target = ImageDimensions(nextWidth, nextHeight)
            }

            return Result.failure(
                IllegalStateException("Cover image is still larger than ${maxBytes / (1024 * 1024)} MB after compression."),
            )
        } finally {
            recycleBitmap(currentBitmap)
        }
    }

    companion object {
        const val DEFAULT_MAX_DIMENSION_PX = 1600
        const val DEFAULT_MAX_UPLOAD_BYTES = 1_500_000 // 1.5 MB, well under 5 MB server cap
        private const val MIN_DIMENSION_PX = 320
        private const val MAX_DIMENSION_RETRIES = 4
    }
}

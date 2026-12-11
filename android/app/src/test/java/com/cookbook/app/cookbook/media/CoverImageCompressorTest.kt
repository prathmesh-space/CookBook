package com.cookbook.app.cookbook.media

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CoverImageCompressorTest {

    @Test
    fun calculateInSampleSizeDownsamplesLargeImagesByPowersOfTwo() {
        assertEquals(1, ImageDownscaleMath.calculateInSampleSize(1200, 800, maxDimensionPx = 1600))
        assertEquals(1, ImageDownscaleMath.calculateInSampleSize(1600, 1200, maxDimensionPx = 1600))
        assertEquals(2, ImageDownscaleMath.calculateInSampleSize(4000, 3000, maxDimensionPx = 1600))
        assertEquals(4, ImageDownscaleMath.calculateInSampleSize(6400, 4800, maxDimensionPx = 1600))
        assertEquals(2, ImageDownscaleMath.calculateInSampleSize(3200, 1800, maxDimensionPx = 1600))
    }

    @Test
    fun calculateTargetDimensionsPreservesAspectRatioWithinMaxDimension() {
        val landscape = ImageDownscaleMath.calculateTargetDimensions(4000, 3000, maxDimensionPx = 1600)
        assertEquals(1600, landscape.width)
        assertEquals(1200, landscape.height)

        val portrait = ImageDownscaleMath.calculateTargetDimensions(3000, 4000, maxDimensionPx = 1600)
        assertEquals(1200, portrait.width)
        assertEquals(1600, portrait.height)

        val small = ImageDownscaleMath.calculateTargetDimensions(800, 600, maxDimensionPx = 1600)
        assertEquals(800, small.width)
        assertEquals(600, small.height)
    }

    @Test
    fun compressWithinBoundsStepsDownQualityUntilBelowMaxBytes() {
        val attemptedQualities = mutableListOf<Int>()
        val compressor = CoverImageCompressor(
            maxDimensionPx = 1600,
            maxBytes = 1_500_000,
            qualitySteps = listOf(85, 75, 65, 55, 45),
        )

        val result = compressor.compress(
            sourceWidth = 4000,
            sourceHeight = 3000,
            decodeAndScale = { sampleSize, targetWidth, targetHeight ->
                assertEquals(2, sampleSize)
                assertEquals(1600, targetWidth)
                assertEquals(1200, targetHeight)
                FakeBitmapHandle(width = targetWidth, height = targetHeight)
            },
            encodeJpeg = { _, quality ->
                attemptedQualities.add(quality)
                when (quality) {
                    85 -> ByteArray(2_000_000)
                    75 -> ByteArray(1_600_000)
                    else -> ByteArray(1_200_000)
                }
            },
            resizeBitmap = { handle, width, height -> FakeBitmapHandle(width, height) },
            recycleBitmap = {},
        )

        assertTrue(result.isSuccess)
        val compressed = result.getOrThrow()
        assertEquals(listOf(85, 75, 65), attemptedQualities)
        assertTrue(compressed.bytes.size <= 1_500_000)
        assertEquals("image/jpeg", compressed.contentType)
        assertEquals(1600, compressed.width)
        assertEquals(1200, compressed.height)
    }

    @Test
    fun compressWithinBoundsDownscalesFurtherWhenLowestQualityStillExceedsMaxBytes() {
        val encodedSizes = mutableListOf<Pair<Int, Int>>()
        val recycled = mutableListOf<String>()
        val compressor = CoverImageCompressor(
            maxDimensionPx = 1600,
            maxBytes = 1_000_000,
            qualitySteps = listOf(85, 55),
        )

        val result = compressor.compress(
            sourceWidth = 3200,
            sourceHeight = 2400,
            decodeAndScale = { _, targetWidth, targetHeight ->
                FakeBitmapHandle(targetWidth, targetHeight, tag = "initial")
            },
            encodeJpeg = { handle, _ ->
                encodedSizes.add(handle.width to handle.height)
                if (handle.width > 1200) ByteArray(1_400_000) else ByteArray(700_000)
            },
            resizeBitmap = { _, width, height ->
                FakeBitmapHandle(width, height, tag = "resized-$width")
            },
            recycleBitmap = { recycled.add(it.tag) },
        )

        assertTrue(result.isSuccess)
        val compressed = result.getOrThrow()
        assertTrue(compressed.width < 1600)
        assertTrue(compressed.bytes.size <= 1_000_000)
        assertTrue(recycled.contains("initial"))
    }

    private data class FakeBitmapHandle(
        val width: Int,
        val height: Int,
        val tag: String = "bmp",
    )
}

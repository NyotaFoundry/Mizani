package com.mizani.money

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateChannelTest {
    @Test fun releaseAndUnknownBuildsNeverDependOnInstallerMetadata() {
        for (type in listOf("release", "future")) {
            assertTrue(usesPlayUpdates(type) { error("Must not query installer") })
        }
    }

    @Test fun onlyExplicitDirectAndDevelopmentBuildsCanUseManualUpdatesOutsidePlay() {
        for (type in listOf("direct", "debug")) {
            assertTrue(usesPlayUpdates(type) { "com.android.vending" })
            assertFalse(usesPlayUpdates(type) { "com.android.shell" })
            assertFalse(usesPlayUpdates(type) { null })
        }
    }
}

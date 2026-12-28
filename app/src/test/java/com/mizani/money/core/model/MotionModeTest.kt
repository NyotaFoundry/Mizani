package com.mizani.money.core.model

import org.junit.Assert.assertEquals
import org.junit.Test

class MotionModeTest {
    @Test fun autoConservesResourcesAndSystemDisableAlwaysWins() {
        assertEquals(MotionMode.AUTO, MotionMode.fromStored(null))
        assertEquals(MotionMode.AUTO, MotionMode.fromStored("unknown"))
        assertEquals(MotionMode.FULL, MotionMode.AUTO.resolve(true, false, false))
        assertEquals(MotionMode.REDUCED, MotionMode.AUTO.resolve(true, true, false))
        assertEquals(MotionMode.REDUCED, MotionMode.AUTO.resolve(true, false, true))
        for (mode in MotionMode.entries) {
            assertEquals(mode, MotionMode.fromStored(mode.name))
            assertEquals(MotionMode.OFF, mode.resolve(false, false, false))
            if (mode != MotionMode.AUTO) assertEquals(mode, mode.resolve(true, true, true))
        }
    }
}

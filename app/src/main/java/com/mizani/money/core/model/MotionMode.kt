package com.mizani.money.core.model

enum class MotionMode {
    AUTO, FULL, REDUCED, OFF;

    fun resolve(animations: Boolean, powerSave: Boolean, lowRam: Boolean): MotionMode = when {
        !animations -> OFF
        this != AUTO -> this
        powerSave || lowRam -> REDUCED
        else -> FULL
    }

    val transitionMillis: Int get() = if (this == FULL) 220 else 0

    companion object {
        fun fromStored(value: String?) = entries.firstOrNull { it.name == value } ?: AUTO
    }
}

package com.mizani.money.domain.export

import com.mizani.money.core.model.CategoryType
import com.mizani.money.core.model.TransactionType
import com.mizani.money.data.local.CategoryEntity
import com.mizani.money.data.local.TransactionEntity
import com.mizani.money.data.repo.LedgerSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class AnalysisExportTest {
    @Test
    fun `analysis CSV includes only website fields and omits transaction identifiers and personal labels`() {
        val category = CategoryEntity(
            id = "category-private-id",
            name = "Food",
            type = CategoryType.EXPENSE,
            icon = "restaurant",
            colorHex = "#087F72",
            isDefault = false,
            sortOrder = 1,
            createdAt = 1L,
            updatedAt = 1L,
        )
        val transaction = TransactionEntity(
            id = "transaction-private-id",
            type = TransactionType.EXPENSE,
            amountMinor = 12_500L,
            feeMinor = 100L,
            currencyCode = "UGX",
            walletId = "wallet-private-id",
            categoryId = category.id,
            incomeSourceId = "income-source-private-id",
            linkedTransactionId = "linked-private-id",
            note = "private note text",
            payee = "private payee name",
            localDateEpochDay = LocalDate.parse("2026-12-07").toEpochDay(),
            occurredAt = 1L,
            createdAt = 1L,
            updatedAt = 1L,
            sourceAmountMinor = 99_999L,
            sourceFeeMinor = 100L,
            sourceCurrencyCode = "USD",
            exchangeRate = "1.0",
            exchangeRateDate = "2026-12-06",
            sourceProvider = "MTN_MOMO",
            sourceReference = "private-provider-reference",
        )

        val csv = String(buildAnalysisCsvBytes(LedgerSnapshot(categories = listOf(category), transactions = listOf(transaction))), Charsets.UTF_8)
        val rows = csv.trimEnd().split('\n')

        assertEquals("date,type,amount,currency,fee,category", rows.first())
        assertEquals("2026-12-07,EXPENSE,12500,UGX,100,Food", rows.last())
        listOf(
            "transaction-private-id", "wallet-private-id", "income-source-private-id", "linked-private-id",
            "private note text", "private payee name", "private-provider-reference", "MTN_MOMO", "99999", "USD",
        ).forEach { excluded -> assertFalse("unexpected field leaked: $excluded", csv.contains(excluded)) }
    }

    @Test
    fun `analysis CSV refuses row counts the website cannot import`() {
        val row = TransactionEntity(
            id = "id",
            type = TransactionType.EXPENSE,
            amountMinor = 1L,
            currencyCode = "UGX",
            walletId = "wallet",
            localDateEpochDay = 1L,
            occurredAt = 1L,
            createdAt = 1L,
            updatedAt = 1L,
        )

        val error = assertThrows(IllegalArgumentException::class.java) {
            buildAnalysisCsvBytes(LedgerSnapshot(transactions = List(50_001) { row }))
        }

        assertTrue(error.message.orEmpty().contains("analysis_row_limit"))
    }

    @Test
    fun `analysis CSV bounds output to the website file limit`() {
        val category = CategoryEntity(
            id = "category",
            name = "C".repeat(32_767),
            type = CategoryType.EXPENSE,
            icon = "restaurant",
            colorHex = "#087F72",
            isDefault = false,
            sortOrder = 1,
            createdAt = 1L,
            updatedAt = 1L,
        )
        val row = TransactionEntity(
            id = "id",
            type = TransactionType.EXPENSE,
            amountMinor = 1L,
            currencyCode = "UGX",
            walletId = "wallet",
            categoryId = category.id,
            localDateEpochDay = 1L,
            occurredAt = 1L,
            createdAt = 1L,
            updatedAt = 1L,
        )

        val error = assertThrows(IllegalArgumentException::class.java) {
            buildAnalysisCsvBytes(
                LedgerSnapshot(categories = listOf(category), transactions = List(400) { row }),
            )
        }

        assertTrue(error.message.orEmpty().contains("transfer_size"))
    }
}

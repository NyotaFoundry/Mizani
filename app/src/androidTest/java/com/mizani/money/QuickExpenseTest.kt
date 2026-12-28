package com.mizani.money

import android.content.Intent
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.mizani.money.core.legal.LegalDocuments
import com.mizani.money.core.model.TransactionType
import com.mizani.money.core.model.WalletType
import com.mizani.money.data.repo.TransactionDraft
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class QuickExpenseTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val app = ApplicationProvider.getApplicationContext<MizaniApplication>()
    private val repo get() = app.container.financeRepository

    @Before fun setup() {
        TestState.reset()
        runBlocking {
            repo.createWorkspace("UG", "UGX", "Cash", WalletType.CASH, 0)
            val wallet = repo.addWallet("MoMo", WalletType.MOBILE_MONEY, 20_000, "#087F72")
            val transport = repo.snapshot.first().categories.first { it.name == "Transport" }
            repo.saveTransaction(TransactionDraft(
                type = TransactionType.EXPENSE, amountMinor = 1000, walletId = wallet, categoryId = transport.id,
            ))
            app.container.settingsRepository.completeOnboarding("UG", "UGX")
            app.container.settingsRepository.recordLegalAcceptance(
                LegalDocuments.TERMS_VERSION, LegalDocuments.PRIVACY_VERSION, System.currentTimeMillis(),
            )
        }
    }

    @After fun cleanup() = TestState.reset()

    private fun launch() = ActivityScenario.launch<MainActivity>(
        Intent(app, MainActivity::class.java).setAction("com.mizani.money.ADD_EXPENSE")
            .putExtra("amount", 99999L).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    ).also {
        compose.waitUntil(20_000) { compose.onAllNodesWithText("Save expense").fetchSemanticsNodes().isNotEmpty() }
    }

    @Test fun shortcutOpensBlankAmountAndUndoOnlyRemovesNewExpense() {
        launch().use {
            compose.onNodeWithText("MoMo · Transport").assertExists()
            val field = compose.onAllNodes(hasSetTextAction()).onFirst()
            field.assertIsFocused()
            val save = compose.onNodeWithText("Save expense")
            save.assertIsNotEnabled()
            for (invalid in listOf("-50", "1e4", "0", "999999999999999999999")) {
                field.performTextReplacement(invalid)
                save.assertIsNotEnabled()
            }
            field.performTextReplacement("2500")
            save.performClick()
            compose.waitUntil(10_000) { compose.onAllNodesWithText("Undo").fetchSemanticsNodes().isNotEmpty() }
            val saved = runBlocking { repo.snapshot.first().transactions.single { it.amountMinor == 2500L } }
            compose.onNodeWithText("Undo").performClick()
            compose.waitUntil(10_000) {
                runBlocking {
                    val current = repo.snapshot.first()
                    current.transactions.none { it.id == saved.id && it.deletedAt == null } &&
                        current.walletBalances()[saved.walletId] == 19_000L
                }
            }
        }
    }

    @Test fun archivedSelectionsAreNeverSuggested() {
        val old = runBlocking { repo.snapshot.first().transactions.single() }
        runBlocking {
            repo.setWalletArchived(old.walletId, true)
            repo.setCategoryArchived(requireNotNull(old.categoryId), true)
        }
        launch().use {
            compose.onNodeWithText("Cash · Housing & rent").assertExists()
        }
    }
}

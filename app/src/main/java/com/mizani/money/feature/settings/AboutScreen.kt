package com.mizani.money.feature.settings

import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.core.net.toUri
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Feedback
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Shield
import com.google.android.gms.oss.licenses.v2.OssLicensesMenuActivity
import com.mizani.money.ui.components.MizaniAlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.mizani.money.BuildConfig
import com.mizani.money.usesPlayUpdates
import com.mizani.money.core.legal.LegalDocumentId
import com.mizani.money.core.model.AppInfo
import com.mizani.money.data.repo.UpdateCheckResult
import com.mizani.money.data.repo.UpdateRepository
import com.mizani.money.feature.legal.LegalDocumentsDialog
import com.mizani.money.feature.legal.ThirdPartyNoticesDialog
import com.mizani.money.ui.AppUiState
import com.mizani.money.ui.components.MizaniCard
import com.mizani.money.ui.components.MizaniInfoRow
import com.mizani.money.ui.components.MizaniMark
import com.mizani.money.ui.components.MizaniPageContent
import com.mizani.money.ui.components.MizaniSectionCard
import com.mizani.money.ui.components.MizaniSectionDivider
import com.mizani.money.ui.components.MizaniTopBar
import com.mizani.money.ui.components.Spacing
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun AboutScreen(
    state: AppUiState,
    onBack: () -> Unit,
    onFeedback: () -> Unit,
) {
    var legalDocument by rememberSaveable { mutableStateOf<LegalDocumentId?>(null) }
    var showThirdPartyNotices by rememberSaveable { mutableStateOf(false) }
    var isCheckingForUpdate by remember { mutableStateOf(false) }
    var updateMessage by rememberSaveable { mutableStateOf<String?>(null) }
    var releasePageUrl by rememberSaveable { mutableStateOf<String?>(null) }
    var availableVersionName by rememberSaveable { mutableStateOf<String?>(null) }
    var showUpdatePrompt by rememberSaveable { mutableStateOf(false) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val playUpdates = remember(context) { context.usesPlayUpdates() }

    fun checkForUpdates() {
        if (playUpdates || isCheckingForUpdate) return
        isCheckingForUpdate = true
        updateMessage = null
        releasePageUrl = null
        availableVersionName = null
        showUpdatePrompt = false
        scope.launch {
            try {
                when (val result = withContext(Dispatchers.IO) {
                    UpdateRepository().checkForUpdate(BuildConfig.VERSION_CODE)
                }) {
                    UpdateCheckResult.NoReleases -> updateMessage = "No release is available yet."
                    UpdateCheckResult.UpToDate -> updateMessage = "You’re up to date."
                    is UpdateCheckResult.Available -> {
                        updateMessage = "Version ${result.release.versionName} is available."
                        releasePageUrl = result.release.pageUrl
                        availableVersionName = result.release.versionName
                        showUpdatePrompt = true
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                updateMessage = "Couldn’t check for updates. Try again later."
            } finally {
                isCheckingForUpdate = false
            }
        }
    }

    fun openReleasePage() {
        if (playUpdates) return
        val url = releasePageUrl ?: return
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
        } catch (_: ActivityNotFoundException) {
            updateMessage = "No browser is available to open the release."
        }
    }

    fun openPlayListing() {
        val playListingUrl = "https://play.google.com/store/apps/details?id=${context.packageName}"
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, playListingUrl.toUri()))
        } catch (_: ActivityNotFoundException) {
            updateMessage = "No browser is available to open the Play Store listing."
        }
    }

    Column(Modifier.fillMaxSize()) {
        MizaniTopBar(title = "About & privacy", onBack = onBack)
        MizaniPageContent {
            Row(verticalAlignment = Alignment.CenterVertically) {
                MizaniMark(size = 56)
                Spacer(Modifier.width(Spacing.md))
                Column {
                    Text(AppInfo.NAME, style = MaterialTheme.typography.headlineSmall)
                    Text(AppInfo.TAGLINE, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
                    Text("Version ${AppInfo.VERSION} (build ${BuildConfig.VERSION_CODE})", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            MizaniSectionCard {
                MizaniInfoRow(
                    icon = Icons.Rounded.Download,
                    title = if (playUpdates) "App updates" else "Check for updates",
                    modifier = if (playUpdates) {
                        Modifier.semantics {
                            contentDescription = "Open the Google Play Store listing for Mizani"
                        }
                    } else {
                        Modifier
                    },
                    subtitle = when {
                        playUpdates -> "Build ${BuildConfig.VERSION_CODE}. Check Google Play for updates."
                        isCheckingForUpdate -> "Checking for a new version…"
                        else -> "Sideloaded build ${BuildConfig.VERSION_CODE}. Play updates require a Play-installed copy; use the official release check below."
                    },
                    onClick = when {
                        playUpdates -> ::openPlayListing
                        isCheckingForUpdate -> null
                        else -> ::checkForUpdates
                    },
                )
                if (!playUpdates && updateMessage != null) {
                    MizaniSectionDivider()
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = Spacing.md, vertical = Spacing.xs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            updateMessage.orEmpty(),
                            modifier = Modifier.weight(1f),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (releasePageUrl != null) {
                            TextButton(onClick = ::openReleasePage) { Text("View release") }
                        }
                    }
                }
            }

            MizaniSectionCard {
                MizaniInfoRow(
                    icon = Icons.Rounded.Feedback,
                    title = "Send feedback",
                    subtitle = "Share a suggestion, report a problem or ask a question",
                    onClick = onFeedback,
                )
            }

            MizaniCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Shield, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(Spacing.sm))
                    Text("Your privacy", style = MaterialTheme.typography.titleMedium)
                }
                Spacer(Modifier.height(Spacing.sm))
                Text(
                    "Your records stay on this phone. Rate and update checks never include transaction details.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            MizaniCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Lock, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(Spacing.sm))
                    Text("Backups & exports", style = MaterialTheme.typography.titleMedium)
                }
                Spacer(Modifier.height(Spacing.sm))
                Text(
                    "CSV and Excel files are unencrypted. Backups use your passphrase. Uninstalling may erase local data, " +
                        "so create a backup first.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (state.settings.lockEnabled) {
                    Spacer(Modifier.height(Spacing.sm))
                    Text("App lock is on.", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                }
            }

            MizaniCard {
                Text("A money-tracking tool", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(Spacing.sm))
                Text(
                    "Mizani is not a bank, lender, investment adviser or tax service.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            MizaniSectionCard {
                MizaniInfoRow(
                    icon = Icons.Rounded.Description,
                    title = "Terms of Service",
                    subtitle = "How to use Mizani",
                    onClick = { legalDocument = LegalDocumentId.TERMS },
                )
                MizaniSectionDivider()
                MizaniInfoRow(
                    icon = Icons.Rounded.Shield,
                    title = "Privacy Notice",
                    subtitle = "How your information is handled",
                    onClick = { legalDocument = LegalDocumentId.PRIVACY },
                )
                MizaniSectionDivider()
                MizaniInfoRow(
                    icon = Icons.Rounded.Description,
                    title = "Open-source licenses",
                    subtitle = "Licenses for software used by Mizani",
                    onClick = {
                        context.startActivity(Intent(context, OssLicensesMenuActivity::class.java))
                    },
                )
                MizaniSectionDivider()
                MizaniInfoRow(
                    icon = Icons.Rounded.Description,
                    title = "Third-party notices",
                    subtitle = "Required notices for included software and artwork",
                    onClick = { showThirdPartyNotices = true },
                )
            }

        }
    }
    legalDocument?.let { document ->
        LegalDocumentsDialog(initialDocument = document, onClose = { legalDocument = null })
    }
    if (showThirdPartyNotices) {
        ThirdPartyNoticesDialog(onClose = { showThirdPartyNotices = false })
    }
    if (!playUpdates && showUpdatePrompt && availableVersionName != null) {
        MizaniAlertDialog(
            onDismissRequest = { showUpdatePrompt = false },
            title = { Text("Update available") },
            text = {
                Text(
                    "Mizani version $availableVersionName is available. Open the official release page to review the update and installation instructions.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showUpdatePrompt = false
                    openReleasePage()
                }) { Text("View update") }
            },
            dismissButton = {
                TextButton(onClick = { showUpdatePrompt = false }) { Text("Later") }
            },
        )
    }
}

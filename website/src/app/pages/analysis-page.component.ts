import { Component, HostListener, Injector, OnDestroy, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocalAiNoteComponent } from '../components/local-ai-note.component';
import { demoLedgerFile } from '../services/demo-ledger';
import { SiteFooterComponent, SiteHeaderComponent } from '../components/site-shell.component';
import {
  FinanceCsvService,
  ImportedLedger,
} from '../services/finance-csv.service';
import {
  formatMoney,
  LocalReportService,
  LocalSummary,
} from '../services/local-report.service';
import {
  createBrowserEcdhKeyPair,
  decryptTransferChunks,
  deriveTransferAesKey,
  encodeBase64Url,
  exportRawPublicKey,
  isRecord,
  parseTransferQr,
  TRANSFER_CHUNK_BYTES,
  TRANSFER_MAX_BYTES,
  TRANSFER_MAX_CHUNKS,
  TRANSFER_ORIGIN,
  TRANSFER_TTL_MS,
  TransferQrPayload,
  TransferStatus,
} from '../services/transfer-crypto';

interface ChatMessage {
  readonly question: string;
  readonly answer: string;
}

type ReportSource = 'csv' | 'demo' | 'transfer';

interface MonthBar {
  readonly month: string;
  readonly amountLabel: string;
  readonly heightPercent: number;
  readonly negative: boolean;
}

@Component({
  selector: 'mizani-analysis-page',
  standalone: true,
  imports: [RouterLink, SiteFooterComponent, SiteHeaderComponent, LocalAiNoteComponent],
  template: `
    <mizani-site-header />
    <main id="main-content" tabindex="-1" class="analysis-page page-width">
      <section class="analysis-intro" aria-labelledby="analysis-title">
        <div>
          <p class="overline"><span class="overline-rule" aria-hidden="true"></span> Mizani CSV analysis</p>
          <h1 id="analysis-title">Report workspace</h1>
          <p class="analysis-lede">Open a CSV or pair your phone. Check where the money went, including fees and refunds.</p>
        </div>
        <aside class="local-seal" aria-label="Report privacy">
          <strong>Processed in this tab</strong>
          <p>Files you select stay here. A QR transfer uses a temporary encrypted relay. Clear the report when you finish.</p>
        </aside>
      </section>

      <section class="import-panel" aria-labelledby="import-heading">
        <div class="panel-heading">
          <h2 id="import-heading" tabindex="-1">Open a transaction CSV</h2>
          <p>In Mizani’s export settings, choose <strong>Download transactions (CSV)</strong>. The file is readable and unencrypted. Use a device you trust.</p>
        </div>
        <div class="acknowledgements">
          <div class="check-row"><input id="terms-acknowledged" type="checkbox" [checked]="termsAccepted()" (change)="onAcknowledgement('terms', $event)"><label for="terms-acknowledged">I have read and agree to the Website Terms.</label><a routerLink="/terms" target="_blank" rel="noopener" aria-label="Read the Website Terms in a new tab">Read terms</a></div>
          <div class="check-row"><input id="privacy-acknowledged" type="checkbox" [checked]="privacyAccepted()" (change)="onAcknowledgement('privacy', $event)"><label for="privacy-acknowledged">I have read the Website Privacy Notice.</label><a routerLink="/privacy" target="_blank" rel="noopener" aria-label="Read the Website Privacy Notice in a new tab">Read notice</a></div>
          <label class="check-row"><input type="checkbox" [checked]="fileWarningAccepted()" (change)="onAcknowledgement('file', $event)"><span>I understand this export is unencrypted and the report only reflects accepted rows.</span></label>
          <p class="ack-note">Acknowledgements are kept in this tab for this session.</p>
        </div>

        <div class="file-actions">
          <input #csvPicker type="file" accept=".csv,text/csv" hidden [disabled]="!canChooseFile() || loading()" (change)="onFileSelected($event)">
          <button class="button button-dark" type="button" [disabled]="!canChooseFile() || loading() || transferBusy()" [attr.aria-describedby]="errorMessage() ? 'file-limits import-error' : 'file-limits'" (click)="openPicker(csvPicker)">
            {{ loading() ? 'Reading records…' : source() === 'csv' || source() === 'transfer' ? 'Choose another CSV' : 'Choose transaction CSV' }}
          </button>
          @if (!ledger()) {
            <button class="button button-outline" type="button" [disabled]="loading() || transferBusy()" (click)="openDemo()">Try sample report</button>
          }
        </div>
        <p id="file-limits" class="file-limits">Transaction CSV only, up to 10 MB and 50,000 rows. Use the Android app to open a Mizani backup.</p>

        @if (errorMessage()) {
          <p id="import-error" class="import-error" role="alert">{{ errorMessage() }}</p>
        }
        @if (loadMessage()) {
          <p class="import-status" role="status" aria-live="polite">{{ loadMessage() }}</p>
        }
      </section>

      <section class="import-panel transfer-panel" aria-labelledby="transfer-heading">
        <div class="panel-heading">
          <h2 id="transfer-heading">Connect the Mizani app with a QR code</h2>
          <p>Start here, then scan the one-time code with Mizani on your Android phone. Confirm with your Mizani PIN or enabled biometrics, then approve the transfer in the app.</p>
        </div>
        <div class="transfer-disclosure">
          <strong>What the transfer includes</strong>
          <p>Dates, transaction types, amounts, currencies, fees and category names. It leaves out wallet names, payees, notes, income sources, transaction IDs, provider references, schedules, investments and backups.</p>
          <p>The phone encrypts the CSV for this browser. The relay temporarily holds ciphertext that it cannot decrypt for up to ten minutes. This tab decrypts and validates the CSV in memory; a successful transfer replaces the report currently open in this tab. No AI provider receives it.</p>
          <p>Only scan a code displayed on the official Mizani website that you opened yourself. Do not scan a code sent by someone else. Keep the code private: someone who sees it can interrupt this temporary transfer but cannot decrypt its data.</p>
        </div>
        <p id="transfer-prerequisites">To pair, first acknowledge the Website Terms and Privacy Notice above. The CSV file warning applies only to files you open yourself.</p>
        <label class="check-row transfer-consent" for="transfer-acknowledged">
          <input id="transfer-acknowledged" type="checkbox" [checked]="transferAcknowledged()" (change)="onTransferAcknowledgement($event)">
          <span>I want to transfer this minimized transaction data to this website for analysis, where it will be decrypted in this tab.</span>
        </label>
        <div class="file-actions">
          <button class="button button-dark" type="button" aria-describedby="transfer-prerequisites" [disabled]="!canStartTransfer()" (click)="startSecureTransfer()">
            {{ transferBusy() ? 'Waiting for Mizani app…' : 'Create one-time QR code' }}
          </button>
          @if (transferBusy()) {
            <button class="button button-outline" type="button" (click)="cancelSecureTransfer()">Cancel transfer</button>
          }
        </div>
        @if (transferQrData(); as qr) {
          <figure class="transfer-qr">
            <img [src]="qr" width="320" height="320" alt="One-time Mizani transfer code. Scan it only in the Mizani Android app after opening this official website yourself.">
            <figcaption>In Mizani, open More → Export or back up data → Send analysis copy to website. Keep this page open until it finishes.</figcaption>
          </figure>
        }
        @if (transferStatus()) { <p class="import-status" role="status" aria-live="polite">{{ transferStatus() }}</p> }
        @if (transferError()) { <p class="import-error" role="alert">{{ transferError() }}</p> }
        <p class="file-limits">QR transfer requires the official HTTPS website and an available connection service. The ordinary CSV file export remains available.</p>
      </section>

      @if (ledger(); as report) {
        <section class="quality-panel" aria-labelledby="quality-heading">
          <div class="panel-heading">
            <h2 id="quality-heading" tabindex="-1">Data quality</h2><p>The report uses rows that pass validation. Check any rejection reasons below.</p>
          </div>
          <div class="quality-counts">
            <div><strong>{{ report.quality.totalRows }}</strong><span>nonblank rows</span></div>
            <div><strong>{{ report.quality.acceptedRows }}</strong><span>accepted</span></div>
            <div><strong>{{ report.quality.rejectedRows }}</strong><span>rejected</span></div>
            <div><strong>{{ report.quality.blankRows }}</strong><span>blank rows skipped</span></div>
          </div>
          @if (qualityReasons().length > 0) {
            <ul class="quality-reasons" aria-label="Reasons rows were rejected">
              @for (reason of qualityReasons(); track reason.name) {
                <li><span>{{ reason.name }}</span><strong>{{ reason.count }}</strong></li>
              }
            </ul>
          }
          @if (report.rows.length === 0) {
            <p class="empty-report">No rows passed validation. Check the reason counts and export your CSV again from Mizani.</p>
            <button class="button button-outline empty-report" type="button" (click)="clearReport()">Clear report</button>
          }
        </section>
      }

      @if (summary(); as totals) {
        <section class="report-workspace" aria-labelledby="report-heading">
          <div class="report-toolbar">
            <h2 id="report-heading" tabindex="-1">{{ source() === 'demo' ? 'Sample transaction report' : source() === 'transfer' ? 'Transferred transaction report' : 'Transaction report' }}</h2>
            <div class="toolbar-actions">
              @if ((ledger()?.currencies?.length ?? 0) > 1) {
                <label class="currency-picker">Currency
                  <select [value]="selectedCurrency()" (change)="onCurrencyChange($event)" aria-label="Choose currency for this report">
                    @for (currency of ledger()?.currencies ?? []; track currency) { <option [value]="currency">{{ currency }}</option> }
                  </select>
                </label>
              }
              <button class="button button-outline" type="button" (click)="downloadReport(totals)">Download text</button>
              <button class="button button-outline" type="button" (click)="printReport()">Print report</button>
              <button class="button button-outline" type="button" (click)="clearReport()">Clear report</button>
            </div>
          </div>

          @if ((ledger()?.currencies?.length ?? 0) > 1) {
            <p class="currency-note">Currency selection filters the report; it does not convert amounts.</p>
          }

          <p class="report-provenance">{{ dateRangeText(totals) }} · {{ totals.currency }} · {{ totals.acceptedRows }} accepted rows @if (source() === 'demo') { · Fictional records } @else if (source() === 'transfer') { · Received in this tab }</p>

          <div class="summary-ledger" aria-label="Financial summary">
            <article class="summary-cell"><span>Recorded income</span><strong>{{ money(totals.incomeMinor, totals) }}</strong><small>Before recorded fees</small></article>
            <article class="summary-cell"><span>Expense amounts</span><strong>{{ money(totals.expenseMinor, totals) }}</strong><small>Before fees and refunds</small></article>
            <article class="summary-cell"><span>Refund amounts</span><strong>{{ money(totals.refundMinor, totals) }}</strong><small>Recorded refunds only</small></article>
            <article class="summary-cell"><span>Eligible fees</span><strong>{{ money(totals.feeMinor, totals) }}</strong><small>Positive fees; adjustments excluded</small></article>
            <article class="summary-cell summary-net"><span>Recorded change</span><strong>{{ money(totals.netChangeMinor, totals) }}</strong><small>Income − expenses − fees + refunds</small></article>
          </div>
          <p class="method-note">Transfers do not count as income or expense; their positive fees do count. Balance adjustments are excluded. These numbers describe accepted entries only.</p>

          <div class="report-grid">
            <section class="report-card-panel category-panel" aria-labelledby="category-heading">
              <div class="subpanel-heading"><div><h3 id="category-heading">Where recorded spending went</h3><p>Expense amounts less refunds, by category. Fees are excluded from this chart.</p></div></div>
              @if (totals.categoryTotals.length > 0) {
                <figure class="category-figure">
                  <ul class="bar-list">
                    @for (category of totals.categoryTotals; track category.name) {
                      <li>
                        <div class="bar-label"><span>{{ category.name }}</span><strong>{{ money(category.amountMinor, totals) }}</strong></div>
                        <div class="bar-track"><span class="bar-fill" [style.width.%]="category.visualPercent"></span></div>
                      </li>
                    }
                  </ul>
                  <figcaption>Up to six categories with the highest positive net spending.</figcaption>
                </figure>
              } @else {
                <p class="empty-report">No positive category totals are available in these accepted rows.</p>
              }
            </section>

            <section class="report-card-panel month-panel" aria-labelledby="month-heading">
              <div class="subpanel-heading"><div><h3 id="month-heading">Monthly spending</h3><p>Up to six months with accepted records. Expenses less refunds, before fees.</p></div></div>
              @if (monthBars().length > 0) {
                <figure class="month-figure">
                  <div class="month-bars" aria-hidden="true">
                    @for (bar of monthBars(); track bar.month) {
                      <div class="month-column">
                        <div class="month-track month-positive"><span class="month-fill" [style.height.%]="bar.negative ? 0 : bar.heightPercent"></span></div>
                        @if (hasNegativeMonth()) {
                          <div class="month-track month-negative"><span class="month-fill" [style.height.%]="bar.negative ? bar.heightPercent : 0"></span></div>
                        }
                        <span class="month-label">{{ formatMonth(bar.month) }}</span>
                      </div>
                    }
                  </div>
                  <ul class="month-text-alternative">
                    @for (bar of monthBars(); track bar.month) { <li><span>{{ formatMonth(bar.month) }}</span><strong>{{ bar.amountLabel }}</strong></li> }
                  </ul>
                  @if (hasNegativeMonth()) {
                    <figcaption>A bar below the baseline means recorded refunds exceeded expenses that month.</figcaption>
                  }
                </figure>
              } @else {
                <p class="empty-report">No month history is available yet.</p>
              }
            </section>

            <section class="report-card-panel largest-panel" aria-labelledby="largest-heading">
              <div class="subpanel-heading"><div><h3 id="largest-heading">Largest expense amount</h3><p>The largest single expense before fees.</p></div></div>
              @if (totals.largestExpense; as largest) {
                <div class="largest-expense"><strong>{{ money(largest.amountMinor, totals) }}</strong><span>{{ largest.category }}</span><small>{{ largest.date }}</small></div>
              } @else {
                <p class="empty-report">No expense rows were accepted for this currency.</p>
              }
            </section>

            <section class="report-card-panel assistant-panel" aria-labelledby="assistant-heading">
              <div class="subpanel-heading"><div><h3 id="assistant-heading">Ask this report</h3><p>Get rule-based answers about the figures in this report.</p></div></div>
              <div class="question-chips" aria-label="Suggested questions">
                <button type="button" (click)="askPreset('What was my recorded income?')">Recorded income</button>
                <button type="button" (click)="askPreset('Where did I spend most?')">Largest category</button>
                <button type="button" (click)="askPreset('How much did I pay in fees?')">Fees</button>
                <button type="button" (click)="askPreset('Compare the last two recorded months')">Compare months</button>
              </div>
              <ol class="chat-list" aria-live="polite" aria-relevant="additions text" aria-label="Local report answers">
                @for (message of messages(); track $index) {
                  <li><p class="chat-question">{{ message.question }}</p><p class="chat-answer">{{ message.answer }}</p></li>
                }
              </ol>
              <form class="question-form" (submit)="submitQuestion($event)">
                <label class="sr-only" for="report-question">Ask about this report</label>
                <input id="report-question" type="text" maxlength="200" autocomplete="off" [value]="question()" (input)="onQuestionInput($event)" placeholder="Ask about this report">
                <button type="submit" class="button button-dark" [disabled]="!question().trim()">Ask</button>
              </form>
              <p class="assistant-footnote">Typed questions stay in this tab.</p>
            </section>
          </div>
          <mizani-local-ai-note [summary]="totals" />
          <p class="report-disclaimer">The report is for record-keeping. Check the figures against your own records before making decisions.</p>
        </section>
      }
    </main>
    <mizani-site-footer />
  `,
})
export class AnalysisPageComponent implements OnDestroy {
  private readonly injector = inject(Injector);
  private loadSequence = 0;
  private transferController: AbortController | null = null;
  private activeTransfer: (TransferQrPayload & { readonly privateKey: CryptoKey }) | null = null;
  readonly termsAccepted = signal(false);
  readonly privacyAccepted = signal(false);
  readonly fileWarningAccepted = signal(false);
  readonly transferAcknowledged = signal(false);
  readonly transferQrData = signal('');
  readonly transferStatus = signal('');
  readonly transferError = signal('');
  readonly transferBusy = signal(false);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly loadMessage = signal('');
  readonly ledger = signal<ImportedLedger | null>(null);
  readonly source = signal<ReportSource | null>(null);
  readonly selectedCurrency = signal('');
  readonly question = signal('');
  readonly messages = signal<readonly ChatMessage[]>([]);

  readonly canChooseFile = computed(() =>
    this.termsAccepted() && this.privacyAccepted() && this.fileWarningAccepted(),
  );
  readonly canStartTransfer = computed(() =>
    this.termsAccepted() && this.privacyAccepted() && this.transferAcknowledged() &&
      !this.loading() && !this.transferBusy(),
  );
  readonly summary = computed(() => {
    const currentLedger = this.ledger();
    const currency = this.selectedCurrency();
    if (!currentLedger || !currency || currentLedger.rows.length === 0) return null;
    return this.reportService.summarize(currentLedger, currency);
  });
  readonly qualityReasons = computed(() => {
    const quality = this.ledger()?.quality;
    return quality ? Object.entries(quality.rejectionReasons).map(([name, count]) => ({ name, count })) : [];
  });
  readonly monthBars = computed<readonly MonthBar[]>(() => {
    const current = this.summary();
    if (!current) return [];
    const values = current.monthlyTotals.map((item) => item.expenseMinor - item.refundMinor);
    const magnitude = (value: bigint): bigint => value < 0n ? -value : value;
    const max = values.reduce((largest, value) => magnitude(value) > largest ? magnitude(value) : largest, 0n);
    return current.monthlyTotals.map((item, index) => ({
      month: item.month,
      amountLabel: this.money(values[index], current),
      heightPercent: max === 0n ? 0 : Number((magnitude(values[index]) * 10_000n) / max) / 100,
      negative: values[index] < 0n,
    }));
  });
  readonly hasNegativeMonth = computed(() => this.monthBars().some((bar) => bar.negative));

  constructor(
    private readonly csvService: FinanceCsvService,
    private readonly reportService: LocalReportService,
  ) {}

  onAcknowledgement(kind: 'terms' | 'privacy' | 'file', event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    if (kind === 'terms') this.termsAccepted.set(checked);
    if (kind === 'privacy') this.privacyAccepted.set(checked);
    if (kind === 'file') this.fileWarningAccepted.set(checked);
    if (!checked && kind !== 'file' && this.transferBusy()) this.cancelSecureTransfer();
  }

  onTransferAcknowledgement(event: Event): void {
    this.transferAcknowledged.set((event.target as HTMLInputElement).checked);
    if (!this.transferAcknowledged() && this.transferBusy()) this.cancelSecureTransfer();
  }

  async startSecureTransfer(): Promise<void> {
    if (!this.canStartTransfer()) return;
    if (window.location.origin !== TRANSFER_ORIGIN || !window.isSecureContext || !globalThis.crypto?.subtle) {
      this.transferError.set(`Secure app transfer is available only on ${TRANSFER_ORIGIN} in a browser with Web Crypto.`);
      return;
    }

    this.transferError.set('');
    this.transferStatus.set('Preparing a one-time encrypted session…');
    this.transferQrData.set('');
    this.transferBusy.set(true);
    const controller = new AbortController();
    this.transferController = controller;

    try {
      // The lazy browser bundle exposes the CommonJS renderer as its default export.
      const { default: QRCode } = await import('qrcode');
      controller.signal.throwIfAborted();
      const keyPair = await createBrowserEcdhKeyPair();
      const webPublicKey = await exportRawPublicKey(keyPair.publicKey);
      const created = await this.relayJson('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', version: 1, webPublicKey }),
      }, controller.signal);
      if (typeof created['id'] !== 'string' || !Number.isSafeInteger(created['expiresAt'])) {
        throw new Error('The secure transfer service returned an invalid session.');
      }
      const payload = parseTransferQr(JSON.stringify({
        type: 'mizani-transfer',
        v: 1,
        origin: TRANSFER_ORIGIN,
        id: created['id'],
        webPublicKey,
        expiresAt: created['expiresAt'],
      }));
      controller.signal.throwIfAborted();
      const session = { ...payload, privateKey: keyPair.privateKey };
      this.activeTransfer = session;
      const qr = await QRCode.toDataURL(JSON.stringify(payload), {
        errorCorrectionLevel: 'M',
        margin: 4,
        width: 320,
        color: { dark: '#102A32', light: '#FFFFFF' },
      });
      controller.signal.throwIfAborted();
      this.transferQrData.set(qr);
      this.transferStatus.set('Waiting for the Mizani app to scan this code. It expires in ten minutes.');

      const received = await this.receiveTransfer(session, controller.signal);
      try {
        controller.signal.throwIfAborted();
        this.transferStatus.set('Checking the transaction file in this tab…');
        const csvText = new TextDecoder('utf-8', { fatal: true }).decode(received);
        const file = new File([csvText], 'mizani-transfer.csv', { type: 'text/csv' });
        const loaded = await this.loadFile(file, 'transfer', true, controller.signal);
        if (!loaded) {
          if (!controller.signal.aborted) throw new Error('The transferred file did not pass full validation. Start a new transfer and try again.');
          return;
        }
        await this.relayJson('/api/transfers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'consume', id: payload.id }),
        }, controller.signal);
        controller.signal.throwIfAborted();
        this.transferStatus.set('Transfer complete. The report is ready and the relay session was deleted.');
        this.transferAcknowledged.set(false);
        this.activeTransfer = null;
        this.transferQrData.set('');
      } finally {
        received.fill(0);
      }
    } catch (error: unknown) {
      if (this.transferController !== controller || controller.signal.aborted) return;
      this.transferStatus.set('');
      this.transferError.set(error instanceof Error ? error.message : 'The secure transfer could not be completed.');
      this.clearActiveTransfer(true);
    } finally {
      // A cancelled request can finish after a new one has already started.
      if (this.transferController === controller) {
        this.transferController = null;
        this.transferBusy.set(false);
      }
    }
  }

  cancelSecureTransfer(): void {
    this.transferController?.abort();
    this.transferController = null;
    this.transferBusy.set(false);
    this.clearActiveTransfer(true);
    this.transferStatus.set('Transfer cancelled. Any remaining relay data expires within ten minutes.');
    this.transferAcknowledged.set(false);
  }

  private async receiveTransfer(
    session: TransferQrPayload & { readonly privateKey: CryptoKey },
    signal: AbortSignal,
  ): Promise<Uint8Array> {
    while (Date.now() < session.expiresAt) {
      if (signal.aborted) throw new DOMException('Transfer cancelled.', 'AbortError');
      const status = await this.readTransferStatus(session.id, signal);
      this.assertTransferStatus(session, status);
      if (status.totalBytes !== null && status.chunkCount !== null &&
          status.receivedChunks.length === status.chunkCount) {
        const phonePublicKey = status.phonePublicKey;
        if (!phonePublicKey) throw new Error('The transfer is incomplete. Start a new QR session.');
        this.transferStatus.set('Receiving encrypted transaction data…');
        const encryptedChunks: string[] = [];
        for (let index = 0; index < status.chunkCount; index += 1) {
          const chunk = await this.readTransferChunk(session.id, index, signal);
          if (chunk['phonePublicKey'] !== phonePublicKey || typeof chunk['ciphertext'] !== 'string') {
            throw new Error('The encrypted transfer did not match its session. Start a new QR session.');
          }
          encryptedChunks.push(chunk['ciphertext']);
        }
        const aesKey = await deriveTransferAesKey(session.privateKey, phonePublicKey, session.id);
        return decryptTransferChunks(
          aesKey,
          session.id,
          session.expiresAt,
          status.totalBytes,
          status.chunkCount,
          encryptedChunks,
        );
      }
      if (status.totalBytes !== null) this.transferStatus.set('Mizani is sending encrypted transaction data…');
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1_000));
    }
    throw new Error('This QR session expired before the transfer finished. Start a new one.');
  }

  private async readTransferStatus(id: string, signal: AbortSignal): Promise<TransferStatus> {
    const value = await this.relayJson('/api/transfers', {
      method: 'GET',
      headers: { Authorization: `Bearer ${id}` },
    }, signal);
    if (!isRecord(value) || Object.keys(value).sort().join(',') !==
        'chunkCount,createdAt,expiresAt,phonePublicKey,receivedChunks,totalBytes,version,webPublicKey') {
      throw new Error('The transfer service returned invalid session details.');
    }
    return value as unknown as TransferStatus;
  }

  private assertTransferStatus(session: TransferQrPayload, status: TransferStatus): void {
    const now = Date.now();
    if (status.version !== 1 || status.webPublicKey !== session.webPublicKey ||
        status.expiresAt !== session.expiresAt || !Number.isSafeInteger(status.createdAt) ||
        status.createdAt > now + 60_000 || status.expiresAt <= now ||
        status.expiresAt > status.createdAt + TRANSFER_TTL_MS + 1_000 ||
        !Array.isArray(status.receivedChunks)) {
      throw new Error('The transfer session did not match the code created by this website. Start a new QR session.');
    }
    if ((status.totalBytes === null) !== (status.chunkCount === null)) {
      throw new Error('The transfer session has invalid size details.');
    }
    if (status.totalBytes === null) {
      if (status.phonePublicKey !== null || status.receivedChunks.length !== 0) {
        throw new Error('The transfer session has invalid upload details.');
      }
      return;
    }
    if (!Number.isSafeInteger(status.totalBytes) || status.totalBytes < 1 || status.totalBytes > TRANSFER_MAX_BYTES ||
        !Number.isSafeInteger(status.chunkCount) || status.chunkCount! < 1 || status.chunkCount! > TRANSFER_MAX_CHUNKS ||
        status.chunkCount !== Math.ceil(status.totalBytes / TRANSFER_CHUNK_BYTES) ||
        typeof status.phonePublicKey !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(status.phonePublicKey)) {
      throw new Error('The transfer size or public key was invalid. Start a new QR session.');
    }
    const uniqueChunks = new Set(status.receivedChunks);
    if (uniqueChunks.size !== status.receivedChunks.length ||
        status.receivedChunks.some((index) => !Number.isSafeInteger(index) || index < 0 || index >= status.chunkCount!)) {
      throw new Error('The relay returned invalid chunk indexes. Start a new QR session.');
    }
  }

  private async readTransferChunk(id: string, index: number, signal: AbortSignal): Promise<Record<string, unknown>> {
    const value = await this.relayJson(`/api/transfers?chunk=${index}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${id}` },
    }, signal);
    if (!isRecord(value) || Object.keys(value).sort().join(',') !== 'ciphertext,phonePublicKey') {
      throw new Error('The relay returned an invalid transfer chunk.');
    }
    return value;
  }

  private async relayJson(path: string, init: RequestInit, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const timeout = AbortSignal.timeout(5_000);
    const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response: Response;
    try {
      response = await fetch(path, {
        ...init,
        cache: 'no-store',
        credentials: 'omit',
        mode: 'same-origin',
        redirect: 'error',
        signal: combinedSignal,
        headers: { Accept: 'application/json', ...init.headers },
      });
    } catch {
      if (signal?.aborted) throw new DOMException('Transfer cancelled.', 'AbortError');
      throw new Error('The secure transfer service is unavailable. Try again later.');
    }
    let value: unknown;
    try {
      value = await response.json() as unknown;
    } catch {
      throw new Error('The secure transfer service returned an invalid response.');
    }
    if (!response.ok) {
      if (response.status === 404) throw new Error('This transfer session expired or was cleared. Start a new one.');
      if (response.status === 413) throw new Error('This transfer is larger than the supported limit.');
      if (response.status === 425) throw new Error('The transfer is not complete yet. Keep both devices open and try again.');
      if (response.status === 429) throw new Error('Too many transfer sessions are active. Wait a moment and try again.');
      throw new Error('The secure transfer service is unavailable. Try again later.');
    }
    if (!isRecord(value)) throw new Error('The secure transfer service returned an invalid response.');
    return value;
  }

  private clearActiveTransfer(deleteFromRelay: boolean): void {
    const active = this.activeTransfer;
    this.activeTransfer = null;
    this.transferQrData.set('');
    if (deleteFromRelay && active) {
      void this.relayJson('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'consume', id: active.id }),
        keepalive: true,
      }).catch(() => undefined);
    }
  }

  openPicker(input: HTMLInputElement): void {
    if (this.canChooseFile() && !this.loading() && !this.transferBusy()) input.click();
  }

  onFileSelected(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (file && this.canChooseFile() && !this.loading()) {
      void this.loadFile(file, 'csv');
    }
  }

  openDemo(): void {
    if (!this.ledger() && !this.loading()) {
      void this.loadFile(demoLedgerFile(), 'demo');
    }
  }

  private async loadFile(
    file: File,
    source: ReportSource,
    requireAllRowsValid = false,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const sequence = ++this.loadSequence;
    this.errorMessage.set('');
    this.loadMessage.set('Reading transaction records in this tab.');
    this.loading.set(true);
    try {
      const candidate = await this.csvService.readFile(file);
      if (sequence !== this.loadSequence || signal?.aborted) return false;
      if (requireAllRowsValid && (candidate.quality.rejectedRows > 0 || candidate.quality.acceptedRows === 0)) {
        throw new Error('The transferred file contains rows that failed validation. It was not loaded. Start a new transfer and try again.');
      }
      this.ledger.set(candidate);
      this.source.set(source);
      this.selectedCurrency.set(candidate.currencies[0] ?? '');
      this.messages.set([]);
      this.question.set('');
      this.loadMessage.set(source === 'demo'
        ? 'Sample report ready. It uses fictional records.'
        : source === 'transfer'
          ? `Secure transfer received. ${candidate.quality.acceptedRows} rows passed validation.`
          : `${candidate.quality.acceptedRows} rows accepted. ${candidate.quality.rejectedRows} rows rejected.`);
      afterNextRender({
        write: () => {
          if (sequence !== this.loadSequence || document.activeElement !== document.body) return;
          document.getElementById(source === 'demo' ? 'report-heading' : 'quality-heading')?.focus();
        },
      }, { injector: this.injector });
      return true;
    } catch (error: unknown) {
      if (sequence !== this.loadSequence || signal?.aborted) return false;
      this.errorMessage.set(error instanceof Error ? error.message : 'The file could not be read.');
      this.loadMessage.set(this.ledger() ? 'Your previous report remains open.' : '');
      return false;
    } finally {
      if (sequence === this.loadSequence) this.loading.set(false);
    }
  }

  onCurrencyChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (this.ledger()?.currencies.includes(value)) {
      this.selectedCurrency.set(value);
      this.messages.set([]);
      this.question.set('');
    }
  }

  onQuestionInput(event: Event): void {
    this.question.set((event.target as HTMLInputElement).value);
  }

  submitQuestion(event: Event): void {
    event.preventDefault();
    this.askPreset(this.question().trim());
  }

  askPreset(text: string): void {
    const current = this.summary();
    if (!text || !current) return;
    this.messages.update((items) => [
      ...items,
      { question: text, answer: this.reportService.answer(text, current) },
    ].slice(-8));
    this.question.set('');
  }

  money(amount: bigint, summary: LocalSummary): string {
    return formatMoney(amount, summary.currency, summary.fractionDigits);
  }

  formatMonth(month: string): string {
    const date = new Date(`${month}-01T00:00:00Z`);
    return new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(date);
  }

  dateRangeText(summary: LocalSummary): string {
    if (!summary.firstDate || !summary.lastDate) return 'No accepted date range';
    if (summary.firstDate === summary.lastDate) return summary.firstDate;
    return `${summary.firstDate} to ${summary.lastDate}`;
  }

  downloadReport(summary: LocalSummary): void {
    const current = this.ledger();
    if (!current) return;
    const content = this.reportService.buildTextReport(current, summary, new Date(), this.source() === 'demo');
    const reportFile = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(reportFile);
    const link = document.createElement('a');
    link.href = url;
    link.download = this.source() === 'demo' ? 'mizani-sample-report.txt' : 'mizani-local-report.txt';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  printReport(): void {
    window.print();
  }

  clearReport(): void {
    this.resetReport();
    this.loadMessage.set('The report has been cleared from this tab.');
    document.getElementById('import-heading')?.focus();
  }

  @HostListener('window:pagehide')
  resetReport(): void {
    this.transferController?.abort();
    this.transferController = null;
    this.clearActiveTransfer(true);
    this.transferBusy.set(false);
    this.transferAcknowledged.set(false);
    this.transferStatus.set('');
    this.transferError.set('');
    this.loadSequence += 1;
    this.loading.set(false);
    this.ledger.set(null);
    this.source.set(null);
    this.selectedCurrency.set('');
    this.messages.set([]);
    this.question.set('');
    this.errorMessage.set('');
    this.loadMessage.set('');
  }

  ngOnDestroy(): void {
    this.resetReport();
  }
}

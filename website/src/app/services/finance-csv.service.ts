import { Injectable } from '@angular/core';
import { readLedgerFile, type ImportedLedger } from './finance-csv';

export type { ImportedLedger, ImportQuality, LedgerRow, LedgerType } from './finance-csv';

@Injectable({ providedIn: 'root' })
export class FinanceCsvService {
  readFile(file: File): Promise<ImportedLedger> {
    return readLedgerFile(file);
  }
}

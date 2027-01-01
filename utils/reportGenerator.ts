import * as XLSX from 'xlsx';
import path from 'path';

export interface FarmerReportEntry {
  srNo: number;
  farmerName: string;
  contactNumber: string;
  accountCode: string;
  status: 'SUCCESS' | 'DUPLICATE' | 'FAILED';
  remarks: string;
  timestamp: string;
}

/**
 * Live Excel Report Generator for Farmer Registration runs.
 * Updates an Excel spreadsheet in real-time as each farmer record is processed.
 */
export class LiveReportGenerator {
  private readonly filePath: string;
  private readonly entries: FarmerReportEntry[] = [];

  constructor(customFileName?: string) {
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
    const filename = customFileName || `Farmer_Registration_Live_Report_${dateStr}_${timeStr}.xlsx`;

    this.filePath = path.join(__dirname, '..', filename);
  }

  getFilePath(): string {
    return this.filePath;
  }

  /**
   * Records a farmer result and writes it immediately to the Excel spreadsheet.
   */
  addEntry(entry: FarmerReportEntry): void {
    this.entries.push(entry);
    this.save();
  }

  /**
   * Writes all accumulated records to the Excel file with formatted column widths.
   */
  save(): void {
    try {
      const rows = this.entries.map((e) => ({
        'Sr No': e.srNo,
        'Farmer Name': e.farmerName,
        'Contact Number': e.contactNumber,
        'Account Code': e.accountCode,
        'Status': e.status,
        'Remarks / Server Response': e.remarks,
        'Timestamp': e.timestamp,
      }));

      const ws = XLSX.utils.json_to_sheet(rows);

      // Auto-fit column widths
      ws['!cols'] = [
        { wch: 8 },  // Sr No
        { wch: 28 }, // Farmer Name
        { wch: 16 }, // Contact Number
        { wch: 14 }, // Account Code
        { wch: 16 }, // Status
        { wch: 45 }, // Remarks
        { wch: 22 }, // Timestamp
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Registration Report');
      XLSX.writeFile(wb, this.filePath);
    } catch (err: any) {
      if (err?.code === 'EBUSY') {
        try {
          const fallbackPath = this.filePath.replace('.xlsx', '_backup.xlsx');
          const wb = XLSX.utils.book_new();
          const ws = XLSX.utils.json_to_sheet(this.entries.map((e) => ({
            'Sr No': e.srNo,
            'Farmer Name': e.farmerName,
            'Contact Number': e.contactNumber,
            'Account Code': e.accountCode,
            'Status': e.status,
            'Remarks / Server Response': e.remarks,
            'Timestamp': e.timestamp,
          })));
          XLSX.utils.book_append_sheet(wb, ws, 'Registration Report');
          XLSX.writeFile(wb, fallbackPath);
        } catch {
          // ignore lock error
        }
      } else {
        console.error('[Report] Warning: Could not write live report:', err?.message || err);
      }
    }
  }

  getSummary() {
    const total = this.entries.length;
    const success = this.entries.filter((e) => e.status === 'SUCCESS').length;
    const duplicates = this.entries.filter((e) => e.status === 'DUPLICATE').length;
    const failed = this.entries.filter((e) => e.status === 'FAILED').length;
    return { total, success, duplicates, failed };
  }
}

export interface CustomerReportEntry {
  srNo: number;
  customerName: string;
  contactNumber: string;
  status: 'SUCCESS' | 'DUPLICATE' | 'FAILED';
  remarks: string;
  timestamp: string;
}

/**
 * Live Excel Report Generator for Customer Registration runs.
 * Updates an Excel spreadsheet in real-time as each customer record is processed.
 */
export class LiveCustomerReportGenerator {
  private readonly filePath: string;
  private readonly entries: CustomerReportEntry[] = [];

  constructor(customFileName?: string) {
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
    const filename = customFileName || `Customer_Registration_Live_Report_${dateStr}_${timeStr}.xlsx`;

    this.filePath = path.join(__dirname, '..', filename);
  }

  getFilePath(): string {
    return this.filePath;
  }

  addEntry(entry: CustomerReportEntry): void {
    this.entries.push(entry);
    this.save();
  }

  save(): void {
    try {
      const rows = this.entries.map((e) => ({
        'Sr No': e.srNo,
        'Customer Name': e.customerName,
        'Contact Number': e.contactNumber,
        'Status': e.status,
        'Remarks / Server Response': e.remarks,
        'Timestamp': e.timestamp,
      }));

      const ws = XLSX.utils.json_to_sheet(rows);

      ws['!cols'] = [
        { wch: 8 },  // Sr No
        { wch: 30 }, // Customer Name
        { wch: 18 }, // Contact Number
        { wch: 16 }, // Status
        { wch: 45 }, // Remarks
        { wch: 22 }, // Timestamp
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Customer Registration Report');
      XLSX.writeFile(wb, this.filePath);
    } catch (err: any) {
      if (err?.code === 'EBUSY') {
        try {
          const fallbackPath = this.filePath.replace('.xlsx', '_backup.xlsx');
          const wb = XLSX.utils.book_new();
          const ws = XLSX.utils.json_to_sheet(this.entries.map((e) => ({
            'Sr No': e.srNo,
            'Customer Name': e.customerName,
            'Contact Number': e.contactNumber,
            'Status': e.status,
            'Remarks / Server Response': e.remarks,
            'Timestamp': e.timestamp,
          })));
          XLSX.utils.book_append_sheet(wb, ws, 'Customer Registration Report');
          XLSX.writeFile(wb, fallbackPath);
        } catch {
          // ignore lock error
        }
      } else {
        console.error('[Customer Report] Warning: Could not write live report:', err?.message || err);
      }
    }
  }

  getSummary() {
    const total = this.entries.length;
    const success = this.entries.filter((e) => e.status === 'SUCCESS').length;
    const duplicates = this.entries.filter((e) => e.status === 'DUPLICATE').length;
    const failed = this.entries.filter((e) => e.status === 'FAILED').length;
    return { total, success, duplicates, failed };
  }
}

export interface MilkCollectionReportEntry {
  srNo: number;
  date: string;
  shift: string;
  accountNo: string;
  farmerName: string;
  milkType: string;
  qty: string;
  fat: string;
  clr: string;
  snf: string;
  rate: string;
  amount: string;
  status: 'SUCCESS' | 'DUPLICATE' | 'FAILED';
  remarks: string;
  timestamp: string;
}

/**
 * Live Excel Report Generator for Milk Collection runs.
 * Updates an Excel spreadsheet in real-time as each collection entry is processed.
 */
export class LiveMilkCollectionReportGenerator {
  private readonly filePath: string;
  private readonly entries: MilkCollectionReportEntry[] = [];

  constructor(customFileName?: string) {
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const timeStr = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
    const filename = customFileName || `Milk_Collection_Live_Report_${dateStr}_${timeStr}.xlsx`;

    this.filePath = path.join(__dirname, '..', filename);
  }

  getFilePath(): string {
    return this.filePath;
  }

  addEntry(entry: MilkCollectionReportEntry): void {
    this.entries.push(entry);
    this.save();
  }

  save(): void {
    const buildRows = () =>
      this.entries.map((e) => ({
        'Sr No': e.srNo,
        'Date': e.date,
        'Shift': e.shift,
        'Account No': e.accountNo,
        'Farmer Name': e.farmerName,
        'Milk Type': e.milkType,
        'Qty (Ltr)': e.qty,
        'FAT': e.fat,
        'CLR': e.clr,
        'SNF': e.snf,
        'Rate': e.rate,
        'Amount': e.amount,
        'Status': e.status,
        'Remarks / Server Response': e.remarks,
        'Timestamp': e.timestamp,
      }));

    try {
      const ws = XLSX.utils.json_to_sheet(buildRows());

      ws['!cols'] = [
        { wch: 8 },  // Sr No
        { wch: 14 }, // Date
        { wch: 10 }, // Shift
        { wch: 12 }, // Account No
        { wch: 28 }, // Farmer Name
        { wch: 12 }, // Milk Type
        { wch: 12 }, // Qty (Ltr)
        { wch: 8 },  // FAT
        { wch: 10 }, // CLR
        { wch: 8 },  // SNF
        { wch: 10 }, // Rate
        { wch: 12 }, // Amount
        { wch: 14 }, // Status
        { wch: 45 }, // Remarks
        { wch: 18 }, // Timestamp
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Milk Collection Report');
      XLSX.writeFile(wb, this.filePath);
    } catch (err: any) {
      if (err?.code === 'EBUSY') {
        try {
          const fallbackPath = this.filePath.replace('.xlsx', '_backup.xlsx');
          const wb = XLSX.utils.book_new();
          const ws = XLSX.utils.json_to_sheet(buildRows());
          XLSX.utils.book_append_sheet(wb, ws, 'Milk Collection Report');
          XLSX.writeFile(wb, fallbackPath);
        } catch {
          // ignore lock error
        }
      } else {
        console.error('[Milk Collection Report] Warning: Could not write live report:', err?.message || err);
      }
    }
  }

  getSummary() {
    const total = this.entries.length;
    const success = this.entries.filter((e) => e.status === 'SUCCESS').length;
    const duplicates = this.entries.filter((e) => e.status === 'DUPLICATE').length;
    const failed = this.entries.filter((e) => e.status === 'FAILED').length;
    return { total, success, duplicates, failed };
  }
}

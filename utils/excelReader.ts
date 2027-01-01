import * as XLSX from 'xlsx';
import path from 'path';

export interface FarmerRecord {
  nameInEnglish: string;
  nameInRegional: string;
  contactNumber: string;
  accountCode: string;
}

export interface CustomerRecord {
  nameInEnglish: string;
  nameInRegional: string;
  contactNumber: string;
}

export interface MilkCollectionRecord {
  date?: string;
  shift?: string;
  accountNo: string;
  milkType?: string;
  warehouse?: string;
  qty: string;
  fat: string;
  clr?: string;
  snf?: string;
}

/**
 * Converts an Excel serial date number (or date string) to DD/MM/YYYY format.
 */
function formatExcelDate(value: any): string {
  if (value === undefined || value === null || value === '') return '';

  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.d).padStart(2, '0')}/${String(parsed.m).padStart(2, '0')}/${parsed.y}`;
    }
  }

  return String(value).trim();
}

/**
 * Helper to safely extract a value from a row using multiple possible column headers
 * with trimmed, case-insensitive, and normalized matching.
 */
function extractColumnValue(row: Record<string, any>, candidateHeaders: string[]): string {
  // 1. Direct match
  for (const header of candidateHeaders) {
    if (row[header] !== undefined && row[header] !== null) {
      const val = String(row[header]).trim();
      if (val !== '') return val;
    }
  }

  // 2. Normalized match (lowercase, removing special characters/spaces)
  const normalizedEntries = Object.entries(row).map(([k, v]) => ({
    normKey: k.toLowerCase().replace(/[^a-z0-9]/g, ''),
    rawKey: k,
    value: v,
  }));

  for (const header of candidateHeaders) {
    const targetNorm = header.toLowerCase().replace(/[^a-z0-9]/g, '');
    const matched = normalizedEntries.find((e) => e.normKey === targetNorm);
    if (matched && matched.value !== undefined && matched.value !== null) {
      const val = String(matched.value).trim();
      if (val !== '') return val;
    }
  }

  // 3. Substring match
  for (const header of candidateHeaders) {
    const targetNorm = header.toLowerCase().replace(/[^a-z0-9]/g, '');
    const matched = normalizedEntries.find(
      (e) => e.normKey.includes(targetNorm) || targetNorm.includes(e.normKey)
    );
    if (matched && matched.value !== undefined && matched.value !== null) {
      const val = String(matched.value).trim();
      if (val !== '') return val;
    }
  }

  return '';
}

/**
 * Reads farmer registration records from the Excel file "Farmer Shewale Dairy Aut.xlsx".
 * 
 * Rules applied:
 * 1. Takes the same input from Excel for both "Name in English" and "Name in regional Language".
 * 2. Uses the same account code for cow and buffalo for the same user.
 * 3. Maps contact number from Excel to the contact number field.
 */
export function getFarmersFromExcel(
  filePath: string = path.join(__dirname, '../Farmer Shewale Dairy Aut.xlsx')
): FarmerRecord[] {
  const workbook = XLSX.readFile(filePath);
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];

  // Raw row objects from SheetJS
  const rawData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet);

  return rawData
    .map((row) => {
      // 1. Name: Extract name from Excel
      const rawName = extractColumnValue(row, [
        'Name in English /Name in regional Language ',
        'Name in English /Name in regional Language',
        'Name in English / Name in regional Language',
        'Name in English',
        'Name in regional Language',
        'Farmer Name',
        'Customer Name',
        'Name',
      ]);
      const name = String(rawName).trim();

      // 3. Contact Number: Extract contact / mobile number
      const rawContact = extractColumnValue(row, [
        'Contact Number',
        'Contact Number*',
        'Mobile No',
        'Mobile Number',
        'Phone Number',
        'Phone',
      ]);
      const contactNumber = String(rawContact).replace(/\.0$/, '').replace(/\s+/g, '').trim();

      // 2. Account Code: Extract account code (used for both Cow and Buffalo)
      const rawCode = extractColumnValue(row, [
        'Account code',
        'Account Code',
        'Account Code*',
        'Account No',
        'Acc Code',
        'Code',
      ]);
      const accountCode = String(rawCode).replace(/\.0$/, '').trim();

      return {
        // Requirement 1: Same input from Excel for Name in English and Name in regional Language
        nameInEnglish: name,
        nameInRegional: name,
        // Requirement 3: Contact number for contact number field
        contactNumber,
        // Requirement 2: Same account code for cow and buffalo
        accountCode,
      };
    })
    .filter((f) => f.nameInEnglish !== '' || f.contactNumber !== '' || f.accountCode !== '');
}

/**
 * Reads customer records from the Excel file "Shewale dairy Customer List.xlsx".
 *
 * Requirements:
 * 1. Name in English and Name in regional Language receive the same data from Excel.
 * 2. Contact Number provided in Excel mapped to Contact Number field.
 */
export function getCustomersFromExcel(
  filePath: string = path.join(__dirname, '../Shewale dairy Customer List.xlsx')
): CustomerRecord[] {
  const workbook = XLSX.readFile(filePath);
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];

  const rawData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet);

  return rawData
    .map((row) => {
      // 1. Name: Extract customer name from Excel
      const rawName = extractColumnValue(row, [
        'Name in english / name in regional language',
        'Name in english / name in regional language ',
        'Name in English /Name in regional Language ',
        'Name in English',
        'Customer Name',
        'Name',
      ]);
      const name = String(rawName).trim();

      // 2. Contact Number: Extract contact / mobile number
      const rawContact = extractColumnValue(row, [
        'Contact number',
        'Contact number ',
        'Contact Number',
        'Mobile No',
        'Mobile Number',
        'Phone',
      ]);
      const contactNumber = String(rawContact).replace(/\.0$/, '').replace(/\s+/g, '').trim();

      return {
        // Requirement 1: name in english and name in regional language same data for both fields
        nameInEnglish: name,
        nameInRegional: name,
        // Requirement 2: contact number provided in excel
        contactNumber,
      };
    })
    .filter((c) => c.nameInEnglish !== '' || c.contactNumber !== '');
}

/**
 * Reads milk collection records from Excel (default: "Milk Collection.xlsx" or MILK_COLLECTION_EXCEL env var).
 *
 * Supported columns (case/spacing insensitive):
 * - Date (optional, DD/MM/YYYY or Excel date)
 * - Shift (optional: Morning / Evening)
 * - Account No (required)
 * - Milk Type (optional: Cow / Buffalo)
 * - Warehouse (optional: e.g. Godown)
 * - Qty / Quantity (required, in Litres)
 * - FAT (required)
 * - CLR / Degree (optional)
 * - SNF (optional)
 */
export function getMilkCollectionsFromExcel(
  filePath: string = process.env.MILK_COLLECTION_EXCEL ||
    path.join(__dirname, '../Milk Collection.xlsx')
): MilkCollectionRecord[] {
  const workbook = XLSX.readFile(filePath);
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];

  const rawData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet);

  return rawData
    .map((row) => {
      const rawDate = extractColumnValue(row, [
        'Date',
        'Collection Date',
        'Entry Date',
      ]);
      const dateValue =
        rawDate !== '' && !Number.isNaN(Number(rawDate)) && Number(rawDate) > 30000
          ? formatExcelDate(Number(rawDate))
          : formatExcelDate(rawDate);

      const shift = extractColumnValue(row, ['Shift', 'Session']);

      const rawAccountNo = extractColumnValue(row, [
        'Account No.',
        'Account No',
        'Account Code',
        'Acc No',
        'Acc Code',
        'Farmer Code',
        'Code',
      ]);
      const accountNo = String(rawAccountNo).replace(/\.0$/, '').trim();

      const milkType = extractColumnValue(row, [
        'Milk Type',
        'Animal Type',
        'Type',
      ]);

      const warehouse = extractColumnValue(row, [
        'Warehouse',
        'Godown',
        'Store',
      ]);

      const qty = extractColumnValue(row, [
        'Qty (Ltrs.)',
        'Qty (Ltr)',
        'Qty',
        'Quantity',
        'Liters',
        'Litres',
        'Weight',
      ]);

      const fat = extractColumnValue(row, ['FAT', 'Fat', 'FAT %']);
      const clr = extractColumnValue(row, ['CLR (Degree)', 'CLR', 'Degree', 'Lactometer']);
      const snf = extractColumnValue(row, ['SNF', 'Snf', 'SNF %']);

      return {
        date: dateValue || undefined,
        shift: shift || undefined,
        accountNo,
        milkType: milkType || undefined,
        warehouse: warehouse || undefined,
        qty,
        fat,
        clr: clr || undefined,
        snf: snf || undefined,
      };
    })
    .filter((r) => r.accountNo !== '' && r.qty !== '');
}

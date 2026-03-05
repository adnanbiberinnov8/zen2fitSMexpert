import ExcelJS from "exceljs";
import path from "path";

const SAMPLE_USERS = [
  { email: "john.doe@example.com", firstName: "John", lastName: "Doe", phone: "+38641123456", userType: "loyalty", country: "SI", city: "Ljubljana", language: "sl", dateOfBirth: "1990-05-15", consentEmail: "true", consentSms: "true", tags: "vip,active", source: "website" },
  { email: "jane.smith@example.com", firstName: "Jane", lastName: "Smith", phone: "+38641234567", userType: "newsletter", country: "SI", city: "Maribor", language: "sl", dateOfBirth: "1985-11-22", consentEmail: "true", consentSms: "false", tags: "newsletter", source: "signup_form" },
  { email: "max.mueller@example.com", firstName: "Max", lastName: "Müller", phone: "+4917612345678", userType: "cold", country: "DE", city: "Berlin", language: "de", dateOfBirth: "1992-03-10", consentEmail: "false", consentSms: "false", tags: "", source: "excel_import" },
  { email: "anna.kovac@example.com", firstName: "Anna", lastName: "Kovač", phone: "+38640987654", userType: "loyalty", country: "SI", city: "Celje", language: "sl", dateOfBirth: "1988-07-30", consentEmail: "true", consentSms: "true", tags: "loyalty,repeat_buyer", source: "pos" },
  { email: "peter.novak@example.com", firstName: "Peter", lastName: "Novak", phone: "", userType: "newsletter", country: "HR", city: "Zagreb", language: "hr", dateOfBirth: "", consentEmail: "true", consentSms: "false", tags: "newsletter", source: "landing_page" },
];

const COLUMNS = [
  { header: "Email", key: "email", width: 30 },
  { header: "First Name", key: "firstName", width: 15 },
  { header: "Last Name", key: "lastName", width: 15 },
  { header: "Phone", key: "phone", width: 20 },
  { header: "User Type", key: "userType", width: 12 },
  { header: "Country", key: "country", width: 10 },
  { header: "City", key: "city", width: 15 },
  { header: "Language", key: "language", width: 10 },
  { header: "Date of Birth", key: "dateOfBirth", width: 15 },
  { header: "Consent Email", key: "consentEmail", width: 15 },
  { header: "Consent SMS", key: "consentSms", width: 15 },
  { header: "Tags", key: "tags", width: 20 },
  { header: "Source", key: "source", width: 15 },
];

async function generate() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Users");

  sheet.columns = COLUMNS;

  // Style header row
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } };
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };

  for (const user of SAMPLE_USERS) {
    sheet.addRow(user);
  }

  const outPath = path.join(process.cwd(), "samples", "sample-import.xlsx");
  await workbook.xlsx.writeFile(outPath);
  console.log(`Sample Excel written to ${outPath}`);
}

generate().catch(console.error);

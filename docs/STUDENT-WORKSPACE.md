# Student workspace design

Status: proposed design for the next student milestone. This document describes the first student-management flow. It does not authorize collecting student data before the feature, retention rules, and school approval process are implemented.

## Goal and scope

Teachers should be able to create a class roster once, assign work to that class, and review submissions. The first release supports one teacher and one school account. A student does not need a full teacher account. A class invite link or short join code identifies the class. Teacher reports and student work remain separate data domains.

## Primary flow: Excel upload

1. The teacher opens **Students**, selects a class, and chooses **Import Excel**.
2. Offer a bilingual template or map columns from an existing class list. Require `display_name`. Allow optional `student_code` and `group`. Generate missing codes and flag matching names for teacher review. Never merge by name alone. Preserve leading zeros in text codes and Vietnamese Unicode accents.
3. The teacher uploads `.xlsx` only. Reject legacy .xls, CSV, encrypted, malformed or macro-enabled files with instructions to save as .xlsx. The server validates the file type, size limit, worksheet name, header row, required columns, duplicate codes, blank names, unsupported formulas, and unexpected personal-data columns.
4. The server returns a preview with added, changed, unchanged, and rejected rows. No row is committed before confirmation.
5. The teacher resolves errors or removes rejected rows, reviews the summary, and confirms the import.
6. The import is atomic. A failed confirmation changes nothing. Every successful import records the teacher, class, timestamp, source filename, row counts, and the selected import mode. Default to merge and require an explicit removal review for replacement.

## Manual fallback

The teacher can add a student one at a time with a required display name and a generated or teacher-provided student code. Duplicate codes are rejected. Manual edits show the same preview and confirmation summary as Excel imports.

## Error and recovery cases

Show row number, column, and a repair instruction for each error. Support cancel, download-error-report, retry, and rollback to the previous confirmed roster. Never partially apply an import. Treat a changed student code as a new student unless the teacher explicitly maps it.

## Privacy and access model

Store the minimum data needed for class work. Student records belong to the teacher and school scope. A shared class link or code opens published assignments only. Require a separate private student token to retrieve individual submissions without login. Teachers can see their classes and submissions. Students must not enumerate a class, other students, teacher files, PPCT, or reports. Avoid dates of birth, addresses, government identifiers, and health information in the first release. Define retention, deletion, export, consent, and school-admin procedures before production launch.

## Acceptance criteria

- A valid template of 200 rows previews in under five seconds on the target service.
- Invalid rows identify exact row, column, and correction.
- Preview never writes records.
- Confirmation is all-or-nothing and safe to retry.
- Duplicate and cross-class access tests pass.
- A teacher can undo the latest confirmed import.
- A student can access only their own work with an individual credential.
- Logs exclude names, codes, uploaded spreadsheet contents, and join secrets.

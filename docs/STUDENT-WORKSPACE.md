# Student workspace design

Teachers open **Học sinh** after saving classes in the timetable. Choose a class and download the bilingual Excel template. Use one .xlsx worksheet, up to 5 MB and 500 pupils. The parser recognizes common Vietnamese and English headers. Only the display name is required. Store codes as text to preserve leading zeros.

## Import and recovery

Preview highlights errors and matching names. Fix the workbook and retry or use manual entry. The service generates missing codes. Reuse those codes for later updates. A code refers to one pupil, so never reassign it. Confirmation requires authorization and expires after 15 minutes. A changed roster invalidates older previews.

Merge keeps missing pupils. Replacement removes them and disables their links. The next confirmed change permanently deletes removed records and answers. Undo restores the previous roster once and rotates links. Clearing a roster deletes all class assignments, answers and import history.

## Assignments

Create a text prompt and copy the class link for read-only access. Send each private link separately. Anyone holding a private link can view and update that pupil’s answers without an account. Rotate links if one is disclosed. Refresh submissions to review responses. Use aliases and synthetic examples for testing.

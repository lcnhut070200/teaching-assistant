// Date sources and scope: HOLIDAYS.md. Compare ISO civil dates directly to
// keep the same classroom date even if the teacher is in another time zone.
const solar: Record<string, string> = {
  "01-01": "Tết Dương lịch",
  "04-30": "Ngày Giải phóng miền Nam",
  "05-01": "Ngày Quốc tế Lao động",
  "09-02": "Quốc khánh",
};

const lunar: Record<string, string> = {
  "2022-02-01": "Mùng 1 Tết",
  "2022-04-10": "Giỗ Tổ Hùng Vương",
  "2023-01-22": "Mùng 1 Tết",
  "2023-04-29": "Giỗ Tổ Hùng Vương",
  "2024-02-10": "Mùng 1 Tết",
  "2024-04-18": "Giỗ Tổ Hùng Vương",
  "2025-01-29": "Mùng 1 Tết",
  "2025-04-07": "Giỗ Tổ Hùng Vương",
  "2026-02-17": "Mùng 1 Tết",
  "2026-04-26": "Giỗ Tổ Hùng Vương",
  "2027-02-06": "Mùng 1 Tết",
  "2027-04-16": "Giỗ Tổ Hùng Vương",
  "2028-01-26": "Mùng 1 Tết",
  "2028-04-04": "Giỗ Tổ Hùng Vương",
  "2029-02-13": "Mùng 1 Tết",
  "2029-04-23": "Giỗ Tổ Hùng Vương",
  "2030-02-02": "Mùng 1 Tết",
  "2030-04-12": "Giỗ Tổ Hùng Vương",
};

// Published public-sector breaks, inclusive. Never extrapolate a break to
// a year for which only the date of the observance is known.
const breaks = [
  ["2022-01-31", "2022-02-04", "Tết Nguyên đán"],
  ["2022-09-01", "2022-09-02", "Quốc khánh"],
  ["2023-01-20", "2023-01-26", "Tết Nguyên đán"],
  ["2023-09-01", "2023-09-04", "Quốc khánh"],
  ["2024-02-08", "2024-02-14", "Tết Nguyên đán"],
  ["2024-08-31", "2024-09-03", "Quốc khánh"],
  ["2025-01-25", "2025-02-02", "Tết Nguyên đán"],
  ["2025-08-30", "2025-09-02", "Quốc khánh"],
  ["2026-02-14", "2026-02-22", "Tết Nguyên đán"],
  ["2026-08-29", "2026-09-02", "Quốc khánh"],
  ["2027-02-04", "2027-02-10", "Tết Nguyên đán"],
  ["2027-09-02", "2027-09-05", "Quốc khánh"],
];

export function holidayName(iso: string): string | undefined {
  if (iso >= "2026-11-24" && iso.endsWith("-11-24"))
    return "Ngày Văn hóa Việt Nam";
  return (
    solar[iso.slice(5)] ??
    lunar[iso] ??
    breaks.find(([from, to]) => iso >= from && iso <= to)?.[2]
  );
}

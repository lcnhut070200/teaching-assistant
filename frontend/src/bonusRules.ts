export type Scale = [number, number][];
export const standard: Scale = [
  [5, 1],
  [8, 2],
];
export const points = (n: number) =>
  n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
export function describeScale(scale: Scale) {
  return scale
    .map(([score, amount], i) => {
      const until = scale[i + 1]?.[0];
      const range =
        until != null
          ? score === 0
            ? "Dưới " + points(until)
            : points(score) + " đến dưới " + points(until)
          : score === 0
            ? "Nộp bài"
            : score === 10
              ? "10 điểm"
              : "Từ " + points(score);
      return range + " → +" + points(amount);
    })
    .join(" · ");
}
export type Rows = [string, string][];
export const editable = (scale: Scale): Rows =>
  scale.map(([s, a]) => [
    points(s).replaceAll(".", ""),
    points(a).replaceAll(".", ""),
  ]);
export function inspect(rows: Rows) {
  const scale: Scale = [];
  for (const [i, row] of rows.entries()) {
    const prefix = "Mức " + (i + 1) + " cần ";
    if (row.some((value) => !/^\d{1,4}([.,]\d{1,2})?$/.test(value)))
      return { error: prefix + "hai số, tối đa hai chữ số thập phân.", i };
    const [s, a] = row.map((value) => Number(value.replace(",", ".")));
    if (s > 10 || a <= 0)
      return { error: prefix + "điểm từ 0 đến 10 và điểm cộng lớn hơn 0.", i };
    if (i && (s <= scale[i - 1][0] || a <= scale[i - 1][1]))
      return { error: prefix + "cả hai giá trị lớn hơn mức trước.", i };
    scale.push([s, a]);
  }
  return { scale };
}

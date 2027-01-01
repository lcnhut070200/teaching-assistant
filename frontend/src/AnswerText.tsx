import type { Answer } from "./Assistant";

export function AnswerText({ answer }: { answer: Answer }) {
  const links = answer.details ?? [];
  const labels = new Set(links.map((link) => link.label));
  const text = answer.message
    .split("\n")
    .filter((line) => !labels.has(line))
    .join("\n");
  return (
    <>
      <p className="whitespace-pre-wrap">{text}</p>
      {links.length > 0 && (
        <nav aria-label="Xem chi tiết" className="mt-2 grid gap-1 text-sm">
          {links.map(({ url, label }) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-fit wrap-anywhere text-primary underline underline-offset-4"
            >
              {label}
            </a>
          ))}
        </nav>
      )}
    </>
  );
}

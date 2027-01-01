import { Section } from "./components/shared/Section";
import { FileDown } from "lucide-react";
import { Download, FileText } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "./components/ui/button";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "./components/ui/item";
import { Notice } from "./Notice";
import { request } from "./lib/api";

type Props = {
  base: string;
  classCode: string;
  id: number;
  mode?: "original" | "scores";
};

export function ExamDownloads({ base, classCode, id, mode }: Props) {
  const download = useMutation({
    mutationFn: async ({
      format,
      answers = false,
    }: {
      format: "docx" | "pdf" | "xlsx";
      answers?: boolean;
    }) => {
      const params = new URLSearchParams({ class: classCode });
      const body = new FormData();
      body.set("exam", String(id));
      body.set("xlsx", "1");
      const scores = format === "xlsx";
      const response = scores
        ? await request(base + "results/?" + params, body)
        : await request(
            base +
              "assessments/" +
              id +
              "/original/?" +
              params +
              "&format=" +
              format +
              "&answers=" +
              Number(answers),
          );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = scores
        ? "bang-diem-" + id + ".xlsx"
        : "de-thi-" + id + (answers ? "-co-dap-an." : ".") + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
  });
  if (mode === "scores" && !classCode) return null;
  return (
    <div className="grid min-w-0 gap-3">
      {mode !== "scores" && (
        <Section title="Tải đề gốc" icon={FileDown} summary="PDF · Word">
          <div className="grid gap-3 md:grid-cols-2">
            {(["pdf", "docx"] as const).map((format) => {
              const label = format === "pdf" ? "PDF" : "Word";
              return (
                <Item variant="outline" key={format}>
                  <ItemContent>
                    <ItemTitle>
                      <FileText aria-hidden />
                      {label}
                    </ItemTitle>
                    <ItemDescription>
                      {format === "pdf"
                        ? "Bố cục cố định, sẵn sàng in."
                        : "Có thể chỉnh sửa trong Word."}
                    </ItemDescription>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[false, true].map((answers) => {
                        const text = answers ? "Có đáp án" : "Không đáp án";
                        return (
                          <Button
                            key={text}
                            aria-label={label + " · " + text}
                            variant="outline"
                            disabled={download.isPending}
                            onClick={() => download.mutate({ format, answers })}
                          >
                            <Download aria-hidden />
                            {text}
                          </Button>
                        );
                      })}
                    </div>
                  </ItemContent>
                </Item>
              );
            })}
          </div>
        </Section>
      )}
      {mode !== "original" && classCode && (
        <Button
          className="w-fit bg-card text-card-foreground"
          variant="outline"
          disabled={download.isPending}
          onClick={() => download.mutate({ format: "xlsx" })}
        >
          <Download aria-hidden />
          Xuất Excel điểm
        </Button>
      )}
      {download.error && (
        <Notice tone="error" title="Không tải được tệp">
          {download.error.message}
        </Notice>
      )}
    </div>
  );
}

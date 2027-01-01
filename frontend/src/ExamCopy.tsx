import { Choice } from "./Schedule";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, ChevronDown } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "./components/ui/popover";
import { toast } from "./components/ui/toast";
import type { Assessment } from "./Assessments";

type Props = {
  base: string;
  id: number;
  classCode: string;
  classes: string[];
  label?: string;
};
export function ExamCopy({
  base,
  id,
  classCode,
  classes,
  label = "Nhân bản",
}: Props) {
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [target, setTarget] = useState("");
  const client = useQueryClient();
  const copy = useMutation({
    mutationFn: async (mode: "assessment" | "practice") => {
      const path = base + "assessments/?class=" + encodeURIComponent(classCode);
      const { assessments } = await api<{ assessments: Assessment[] }>(path);
      const exam = assessments.find((item) => item.id === id);
      if (!exam) throw new Error("Không tìm thấy đề. Hãy tải lại danh sách.");
      if (
        mode === "practice" &&
        exam.questions.some((q) => q.kind === "short_text")
      )
        throw new Error(
          "Đề có câu tự luận. Ôn tập hiện chỉ hỗ trợ câu trắc nghiệm.",
        );
      const body = new FormData();
      if (mode === "practice") {
        body.set("action", "draft");
        body.set("mode", "practice");
      } else {
        body.set("action", "create");
        body.set("targetClass", target);
        body.set("durationMinutes", String(exam.durationMinutes ?? ""));
      }
      body.set("title", exam.title.slice(0, 188) + " (bản sao)");
      body.set("instructions", exam.instructions ?? "");
      body.set(
        "questions",
        JSON.stringify(
          exam.questions.map(
            ({ kind, points, prompt, options, explanation }) => ({
              kind,
              points,
              prompt,
              explanation,
              options: options.map(({ text, correct }) => ({ text, correct })),
            }),
          ),
        ),
      );
      await api(
        base + (mode === "practice" ? "practice/" : "assessments/?class="),
        body,
      );
    },
    onSuccess: (_, mode) => {
      setChoosing(false);
      if (mode === "assessment") {
        void client.invalidateQueries({
          queryKey: [base + "assessments/library"],
        });
        void client.invalidateQueries({
          queryKey: [base + "assessments/?class="],
        });
        toast.add({ type: "success", title: "Đã tạo bản nháp trong Đề thi." });
        return;
      }
      void client.invalidateQueries({ queryKey: [base + "practice/"] });
      setOpen(false);
      toast.add({ type: "success", title: "Đã tạo bản nháp trong Ôn tập." });
    },
  });
  return (
    <>
      <Dialog
        open={choosing}
        onOpenChange={(v) => {
          if (!copy.isPending) {
            setChoosing(v);
            copy.reset();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Chọn lớp nhận đề thi bản sao</DialogTitle>
            <DialogDescription>
              Bản sao giữ nguyên nội dung và ở trạng thái nháp. Kiểm tra lịch
              trước khi mở đề.
            </DialogDescription>
          </DialogHeader>
          {classes.length ? (
            <Choice
              label="Lớp giao đề"
              options={[
                "Chọn lớp",
                ...classes.map(
                  (code) =>
                    code + (code === classCode ? " (lớp hiện tại)" : ""),
                ),
              ]}
              value={classes.indexOf(target) + 1}
              change={(i) => setTarget(classes[i - 1] ?? "")}
              disabled={copy.isPending}
            />
          ) : (
            <p>Bạn có thể chọn lớp sau khi tạo lớp học.</p>
          )}
          {copy.error && (
            <p role="alert" className="text-destructive">
              {copy.error.message}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={copy.isPending}
              onClick={() => {
                setChoosing(false);
                copy.reset();
              }}
            >
              Hủy
            </Button>
            <Button
              disabled={
                copy.isPending ||
                (!!classes.length && !classes.includes(target))
              }
              onClick={() => copy.mutate("assessment")}
            >
              {classes.length ? "Nhân bản vào lớp này" : "Tạo bản nháp"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Popover
        open={open}
        onOpenChange={(value) => {
          if (!copy.isPending) {
            setOpen(value);
            copy.reset();
          }
        }}
      >
        <PopoverTrigger render={<Button variant="outline" />}>
          <Copy aria-hidden />
          {label}
          <ChevronDown aria-hidden />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-72 max-w-[calc(100vw-2rem)] gap-1 p-1 [&>button]:w-full [&>button]:justify-start"
          aria-label="Chọn loại bản sao"
        >
          <Button
            variant="ghost"
            disabled={copy.isPending}
            onClick={() => {
              setOpen(false);
              setTarget("");
              setChoosing(true);
            }}
          >
            Nhân bản thành đề thi
          </Button>
          <Button
            variant="ghost"
            disabled={copy.isPending}
            onClick={() => copy.mutate("practice")}
          >
            Nhân bản thành đề ôn tập
          </Button>
          {copy.error && (
            <p role="alert" className="text-destructive">
              {copy.error.message}
            </p>
          )}
        </PopoverContent>
      </Popover>
    </>
  );
}

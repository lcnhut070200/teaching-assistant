import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { api } from "./lib/api";
import { Checkbox } from "./components/ui/checkbox";
import { Label } from "./components/ui/label";
import { Button, buttonVariants } from "./components/ui/button";
import { Section } from "./components/shared/Section";
import { Notice } from "./Notice";
import type { SetItem } from "./Practice";

const rule =
  "Từ 8 điểm được +2, từ 5 đến dưới 8 được +1. Chỉ tính lượt tốt nhất trên thang 10. Làm lại chỉ nhận thêm phần chênh lệch.";
export function BonusOption() {
  return (
    <div className="grid gap-1">
      <Label className="min-h-10 leading-5">
        <Checkbox name="bonus" value="1" />
        Cộng điểm ôn tập vào sổ theo dõi
      </Label>
      <p className="text-sm text-muted-foreground">{rule}</p>
    </div>
  );
}
export function BonusSettings({ item, base }: { item: SetItem; base: string }) {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.set("action", "bonus");
      body.set("id", String(item.id));
      body.set("bonus", item.bonusEnabled ? "0" : "1");
      return api(base + "practice/", body);
    },
    onSuccess: (data) => {
      client.setQueryData([base + "practice/"], data);
      void client.invalidateQueries({
        predicate: (q) =>
          ["practice/", "notebook/"].some((s) =>
            String(q.queryKey[0]).startsWith(base + s),
          ),
      });
    },
  });
  return (
    <Section
      title="Điểm cộng ôn tập"
      summary={item.bonusEnabled ? "Đang bật" : "Đang tắt"}
      icon={Star}
    >
      <p>{rule}</p>
      <p className="text-muted-foreground">
        Áp dụng cho cả lượt đã nộp. Tắt để bỏ điểm cộng của bài này khỏi sổ và
        giữ nguyên kết quả làm bài.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="max-sm:grow"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {item.bonusEnabled ? "Tắt điểm cộng" : "Bật điểm cộng"}
        </Button>
        <a
          className={buttonVariants({
            variant: "outline",
            className: "max-sm:grow",
          })}
          href={
            "/students?" +
            new URLSearchParams({
              year: base.split("/")[1],
              class: item.classCode,
              section: "notebook",
            })
          }
        >
          Mở sổ theo dõi
        </a>
      </div>
      {mutation.error && (
        <Notice tone="error" title="Chưa lưu được cài đặt">
          {mutation.error.message}
        </Notice>
      )}
    </Section>
  );
}

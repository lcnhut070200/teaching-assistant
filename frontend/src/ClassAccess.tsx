import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Link2 } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import {
  Item,
  ItemContent,
  ItemTitle,
  ItemDescription,
  ItemActions,
} from "./components/ui/item";
import { Input } from "./components/ui/input";
import { toast } from "./components/ui/toast";

type Props = { code: string; year: number };

export function ClassAccess({ code, year }: Props) {
  const [fallback, setFallback] = useState("");
  const path = `years/${year}/class-access/?class=${encodeURIComponent(code)}`;
  const link = useClassLink(path);
  const copy = useMutation({
    mutationFn: async () => {
      const { data, error } = await link.refetch();
      if (error || !data) throw error ?? new Error("Không lấy được liên kết.");
      const url = data;
      try {
        await navigator.clipboard.writeText(url);
        toast.add({
          type: "success",
          title: "Đã sao chép liên kết chung của lớp " + code + ".",
        });
      } catch {
        setFallback(url);
      }
    },
    onMutate: () => setFallback(""),
  });
  return (
    <div className="grid min-w-0 gap-2">
      <Item variant="muted" size="sm">
        <ItemContent>
          <ItemTitle>
            <Link2 aria-hidden className="size-4 text-primary" />
            Liên kết chung
          </ItemTitle>
          <ItemDescription>Chỉ xem, không nộp bài</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button
            size="sm"
            variant="outline"
            aria-label={"Sao chép liên kết lớp " + code}
            disabled={copy.isPending}
            onClick={() => copy.mutate()}
          >
            <Copy aria-hidden />
            {copy.isPending ? "Đang lấy…" : "Sao chép"}
          </Button>
        </ItemActions>
      </Item>
      {link.data && (
        <Input
          aria-label={"Liên kết lớp " + code}
          value={link.data}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
        />
      )}
      {copy.isError && (
        <p role="alert" className="text-sm text-error">
          {copy.error.message}
        </p>
      )}
      {fallback && (
        <div className="grid gap-1">
          <p role="status" className="text-sm">
            Trình duyệt chặn sao chép tự động. Chọn và sao chép liên kết phía
            trên.
          </p>
        </div>
      )}
    </div>
  );
}

export function useClassLink(path: string) {
  return useQuery({
    queryKey: [path],
    queryFn: async () => {
      const { join } = await api<{ join: string }>(path, new FormData());
      if (!join) throw new Error("Không lấy được liên kết lớp.");
      return location.origin + "/#" + new URLSearchParams({ join });
    },
    gcTime: 0,
    retry: false,
  });
}

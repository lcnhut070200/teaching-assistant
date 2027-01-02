import { useState } from "react";
import {
  History,
  PencilLine,
  Users,
  Eye,
  Send,
  Save,
  Undo2,
  X,
} from "lucide-react";
import { api, ApiError } from "./lib/api";
import { when } from "./Inbox";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Checkbox } from "./components/ui/checkbox";
import { Label } from "./components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
  SelectItem,
} from "./components/ui/select";
import { Section } from "./components/shared/Section";
import { EmptyState } from "./components/shared/EmptyState";
import type { Account } from "./AdminPortal";

export type Group = { id: number; name: string };
type Draft = {
  id: number;
  version: number;
  title: string;
  body: string;
  selection: number[];
};
type Sent = {
  id: number;
  title: string;
  sent: string;
  recalled: string | null;
  reads: number;
  recipient_count: number;
  author__username: string;
};
export type Notices = { draft: Draft | null; history: Sent[] };
type Preview = {
  id: number;
  version: number;
  preview: string;
  recipients: { id: number; username: string; name: string }[];
};
const muted = "text-sm text-muted-foreground";
const normalize = (s: string) =>
  s.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase();
const searchText = (s: string) =>
  normalize(s).normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

export function GroupField({
  groups,
  initial = "",
  name,
}: {
  groups: Group[];
  initial?: string;
  name: string;
}) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const match = groups.find((g) => normalize(g.name) === normalize(value));
  const choices = groups.filter((g) =>
    searchText(g.name).includes(searchText(value)),
  );
  return (
    <div
      className="grid min-w-0 gap-2"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <Label htmlFor={"school-" + name}>Nhóm trường</Label>
      <Input
        id={"school-" + name}
        name={name}
        className="h-11"
        autoComplete="off"
        maxLength={150}
        placeholder="Tìm hoặc nhập tên nhóm mới"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
      />
      {open && choices.length > 0 && (
        <div className="grid max-h-40 overflow-y-auto rounded-lg border bg-popover p-1">
          {choices.map((g) => (
            <Button
              key={g.id}
              type="button"
              variant="ghost"
              className="h-auto min-h-10 justify-start whitespace-normal text-left"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setValue(g.name);
                setOpen(false);
              }}
            >
              {g.name}
            </Button>
          ))}
        </div>
      )}
      <span className={muted}>
        {match
          ? "Sẽ dùng nhóm " + match.name
          : normalize(value)
            ? "Sẽ tạo nhóm mới khi lưu. Thêm địa phương để phân biệt trường trùng tên."
            : name === "school"
              ? "Giáo viên dùng mã sẽ được xếp vào nhóm này. Có thể để trống."
              : "Nhóm giúp chọn người nhận thông báo. Để trống để bỏ nhóm."}
      </span>
    </div>
  );
}

function Filter({
  title,
  value,
  options,
  change,
}: {
  title: string;
  value: string;
  options: string[];
  change: (s: string) => void;
}) {
  const items = [
    { value: "", label: title },
    ...options.map((s) => ({ value: s, label: s })),
  ];
  return (
    <Select value={value} items={items} onValueChange={(s) => change(s ?? "")}>
      <SelectTrigger
        aria-label={title}
        className="w-full min-w-0 data-[size=default]:h-10"
      >
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AdminNotices({
  accounts,
  state,
  refresh,
}: {
  accounts: Account[];
  state: Notices;
  refresh: () => Promise<void>;
}) {
  const empty = { id: 0, version: 0, title: "", body: "", selection: [] };
  const [draft, setDraft] = useState<Draft>(state.draft ?? empty);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [tag, setTag] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [recall, setRecall] = useState<Sent>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [result, setResult] = useState("");
  const teachers = accounts.filter((a) => a.active && !a.staff && !a.root);
  const groups = [
    ...new Set(teachers.filter((a) => a.groupId).map((a) => a.group)),
  ].sort();
  const tags = [...new Set(teachers.flatMap((a) => a.tags))].sort();
  const selected = new Set(draft.selection);
  const chosen = teachers.filter((a) => selected.has(a.id));
  const missing = selected.size - chosen.length;
  const matches = teachers.filter(
    (a) =>
      (!group || (a.groupId && a.group === group)) &&
      (!tag || a.tags.includes(tag)) &&
      searchText(
        [a.username, a.name, a.school, a.locality, a.group, ...a.tags].join(
          " ",
        ),
      ).includes(searchText(query)),
  );
  function change(patch: Partial<Draft>) {
    setDraft({ ...draft, ...patch });
    setError("");
    setResult("");
  }
  function choose(id: number) {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    change({ selection: [...selected] });
  }
  async function act(action: "draft" | "preview" | "send" | "recall") {
    if (busy) return;
    setBusy(true);
    setError("");
    setResult("");
    const body = new FormData();
    body.set("action", action);
    if (action === "recall" && recall) {
      body.set("id", String(recall.id));
      body.set("confirm", String(recall.id));
    } else if (action === "send" && preview) {
      body.set("id", String(preview.id));
      body.set("preview", preview.preview);
    } else {
      if (
        action === "preview" &&
        (!draft.title.trim() || !draft.body.trim() || !selected.size)
      ) {
        setError("Nhập tiêu đề, nội dung và chọn ít nhất một giáo viên.");
        setBusy(false);
        return;
      }
      body.set("id", String(draft.id));
      body.set("version", String(draft.version));
      body.set("title", draft.title);
      body.set("body", draft.body);
      body.set("recipients", JSON.stringify(draft.selection));
    }
    try {
      const response = await api<Preview>("admin/", body);
      setConflict(false);
      if (action === "draft" || action === "preview") {
        setDraft({ ...draft, id: response.id, version: response.version });
        if (action === "preview") setPreview(response);
        else setResult("Đã lưu bản nháp.");
      } else {
        if (action === "send") {
          setDraft(empty);
          setPreview(undefined);
          setQuery("");
          setGroup("");
          setTag("");
        }
        setRecall(undefined);
        setResult(
          action === "send" ? "Đã gửi thông báo." : "Đã thu hồi thông báo.",
        );
      }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && [401, 403, 409].includes(e.status ?? 0)) {
        setPreview(undefined);
        setRecall(undefined);
        if (e.status === 409) setConflict(true);
        await refresh().catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  }
  const problem = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );
  return (
    <>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <Section
          title="Nội dung thông báo"
          icon={PencilLine}
          summary={draft.id ? "Bản nháp" : undefined}
        >
          <div className="grid gap-3">
            <Label htmlFor="notice-title">Tiêu đề</Label>
            <Input
              id="notice-title"
              className="h-10"
              maxLength={150}
              placeholder="Ví dụ: Lịch tập huấn tháng 9"
              value={draft.title}
              disabled={busy}
              onChange={(e) => change({ title: e.target.value })}
            />
            <Label htmlFor="notice-body">Nội dung</Label>
            <Textarea
              id="notice-body"
              className="min-h-40"
              maxLength={4000}
              value={draft.body}
              disabled={busy}
              onChange={(e) => change({ body: e.target.value })}
              placeholder="Nhập thông tin giáo viên cần biết…"
            />
            <p className={muted}>
              Chỉ gửi trong Lên Lớp. Lưu bản nháp trước khi rời trang.
            </p>
          </div>
        </Section>
        <Section
          title="Người nhận"
          icon={Users}
          summary={"Đã chọn " + chosen.length}
        >
          <div className="grid min-w-0 gap-3">
            {!teachers.length ? (
              <EmptyState
                compact
                kind="classes"
                title="Chưa có giáo viên đang hoạt động"
              />
            ) : (
              <>
                <Input
                  aria-label="Tìm giáo viên"
                  className="h-10"
                  placeholder="Tìm theo tên, tài khoản hoặc trường"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {(groups.length > 0 || tags.length > 0) && (
                  <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                    {!!groups.length && (
                      <Filter
                        title="Tất cả nhóm trường"
                        options={groups}
                        value={group}
                        change={setGroup}
                      />
                    )}
                    {!!tags.length && (
                      <Filter
                        title="Tất cả nhãn"
                        options={tags}
                        value={tag}
                        change={setTag}
                      />
                    )}
                  </div>
                )}
                <div className="flex flex-wrap justify-between gap-2">
                  <Button
                    variant="outline"
                    disabled={busy || !matches.length}
                    onClick={() =>
                      change({
                        selection: [
                          ...new Set([
                            ...draft.selection,
                            ...matches.map((a) => a.id),
                          ]),
                        ],
                      })
                    }
                  >
                    Chọn tất cả ({matches.length})
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy || !selected.size}
                    onClick={() => change({ selection: [] })}
                  >
                    Bỏ chọn tất cả
                  </Button>
                </div>
                <div className="grid max-h-52 overflow-y-auto divide-y rounded-lg border">
                  {matches.map((a) => (
                    <Label
                      key={a.id}
                      className="flex min-h-12 cursor-pointer items-center gap-3 p-3"
                    >
                      <Checkbox
                        disabled={busy}
                        aria-label={"Chọn " + a.username}
                        checked={selected.has(a.id)}
                        onCheckedChange={() => choose(a.id)}
                      />
                      <span className="min-w-0">
                        {a.name || a.username}
                        <span className={"block " + muted}>
                          {[a.name && a.username, a.school, a.locality]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </Label>
                  ))}
                  {!matches.length && (
                    <p className="p-3 text-sm">
                      Không tìm thấy giáo viên phù hợp.
                    </p>
                  )}
                </div>
              </>
            )}
            {!!chosen.length && (
              <div className="flex max-h-36 flex-wrap gap-2 overflow-auto">
                {chosen.map((a) => (
                  <Button
                    key={a.id}
                    variant="secondary"
                    disabled={busy}
                    aria-label={"Bỏ " + a.username}
                    onClick={() => choose(a.id)}
                    className="max-w-full"
                  >
                    <span className="truncate">{a.name || a.username}</span>
                    <X aria-hidden />
                  </Button>
                ))}
              </div>
            )}
            {missing > 0 && (
              <Button
                variant="outline"
                onClick={() => change({ selection: chosen.map((a) => a.id) })}
              >
                Bỏ {missing} tài khoản không còn khả dụng
              </Button>
            )}
          </div>
        </Section>
      </div>
      {!preview && !recall && problem}
      {conflict && (
        <Button
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            setDraft(state.draft ?? empty);
            setConflict(false);
            setError("");
            setResult("");
          }}
        >
          Dùng bản mới nhất trên máy chủ
        </Button>
      )}
      {result && <p role="status">{result}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          disabled={busy || !!missing}
          onClick={() => act("draft")}
        >
          <Save aria-hidden />
          Lưu nháp
        </Button>
        <Button disabled={busy || !!missing} onClick={() => act("preview")}>
          <Eye aria-hidden />
          Xem trước
        </Button>
      </div>
      <Section title="Lịch sử gửi" icon={History}>
        {!state.history.length ? (
          <EmptyState kind="messages" title="Chưa gửi thông báo nào" compact />
        ) : (
          <div className="divide-y">
            {state.history.map((n) => (
              <article
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="grid min-w-0 flex-1 gap-1">
                  <strong>{n.title}</strong>
                  <p className={muted}>
                    {when(n.sent)} · {n.author__username}
                  </p>
                  <p className="text-sm">
                    Đã đọc {n.reads}/{n.recipient_count} ·{" "}
                    {n.recalled ? "Đã thu hồi" : "Đã gửi"}
                  </p>
                </div>
                {!n.recalled && (
                  <Button
                    disabled={busy}
                    variant="destructive"
                    onClick={() => {
                      setError("");
                      setRecall(n);
                    }}
                  >
                    <Undo2 aria-hidden />
                    Thu hồi
                  </Button>
                )}
              </article>
            ))}
          </div>
        )}
      </Section>
      <Dialog
        open={!!(preview || recall)}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setPreview(undefined);
            setRecall(undefined);
            setError("");
          }
        }}
      >
        <DialogContent
          mobileFull
          className="max-h-[90dvh] overflow-y-auto content-start [overflow-wrap:anywhere] sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>
              {recall ? "Thu hồi thông báo?" : "Xem trước thông báo"}
            </DialogTitle>
            <DialogDescription>
              {recall
                ? "Thông báo sẽ biến mất khỏi hộp thư của tất cả người nhận."
                : "Kiểm tra nội dung và người nhận trước khi gửi. Bản nháp đã được lưu."}
            </DialogDescription>
          </DialogHeader>
          <strong className="text-lg">
            {recall?.title ?? draft.title.trim()}
          </strong>
          {preview && (
            <>
              <p className="whitespace-pre-wrap">{draft.body.trim()}</p>
              <div className="grid gap-1 border-t pt-3">
                <strong>Người nhận ({preview.recipients.length})</strong>
                <ul className="grid max-h-52 gap-2 overflow-y-auto text-sm">
                  {preview.recipients.map((a) => {
                    const display =
                      a.name || accounts.find((t) => t.id === a.id)?.name;
                    return (
                      <li key={a.id}>
                        {display && <strong>{display} · </strong>}
                        {a.username}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}
          {problem}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setPreview(undefined);
                setRecall(undefined);
                setError("");
              }}
            >
              {recall ? "Hủy" : "Chỉnh sửa"}
            </Button>
            {recall ? (
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => act("recall")}
              >
                Xác nhận thu hồi
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => act("send")}>
                <Send aria-hidden />
                Gửi thông báo
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

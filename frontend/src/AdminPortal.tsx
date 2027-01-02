import { adminHost, adminPaths, adminPage } from "./lib/adminRoutes";
import { useState, useEffect, type ReactNode } from "react";
import {
  Activity,
  Bell,
  Settings,
  Users,
  Ticket,
  MessagesSquare,
  History,
  ChartColumn,
  ShieldCheck,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./components/ui/collapsible";
import { QRCodeCanvas } from "qrcode.react";
import { AccountMenu } from "./AccountMenu";
import { AppLayout } from "./components/layout/AppLayout";
import { Section } from "./components/shared/Section";
import { ThemePicker } from "./components/shared/ThemePicker";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Checkbox } from "./components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
} from "./components/ui/dialog";
import { api, ApiError } from "./lib/api";
import { usePageTitle } from "./usePageTitle";
import { Message, when, type Entry } from "./Inbox";

import {
  AdminNotices,
  GroupField,
  type Notices,
  type Group,
} from "./AdminNotices";
export type Account = {
  groupId: number | null;
  id: number;
  username: string;
  name: string;
  school: string;
  locality: string;
  group: string;
  tags: string[];
  invite: number | null;
  joined: string;
  last: string | null;
  active: boolean;
  staff: boolean;
  root: boolean;
  classes: number;
  students: number;
  exams: number;
  practice: number;
  years: number;
};
type Code = {
  id: number;
  label: string;
  campaign: string;
  school: string;
  used: number;
  limit: number | null;
  expires: string;
  disabled: boolean;
  state: string;
};
type Data = {
  expiresIn: number;
  root: boolean;
  me: number;
  accounts: Account[];
  notices: Notices | null;
  groups: Group[];
  codes: Code[];
  entries: Entry[];
  growth: { date: string; count: number }[];
  recent: number[];
  events: { actor: number; target: string; action: string; created: string }[];
};
const pages = [
  { id: "overview", label: "Tổng quan", icon: ChartColumn },
  { id: "people", label: "Tài khoản", icon: Users },
  { id: "codes", label: "Mã mời", icon: Ticket },
  { id: "notices", label: "Thông báo", icon: Bell },
  { id: "support", label: "Hỗ trợ", icon: MessagesSquare },
  { id: "events", label: "Nhật ký", icon: History },
];
const grid = "grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3";
const row = "flex flex-wrap items-center gap-2";
const panel =
  "grid min-w-0 content-start gap-3 rounded-xl border bg-card p-4 [overflow-wrap:anywhere]";
const muted = "text-sm text-muted-foreground";
const actions = {
  lock: "Khóa tài khoản",
  unlock: "Mở khóa",
  logout: "Buộc đăng xuất",
  delete: "Xóa tài khoản và dữ liệu",
  promote: "Cấp quyền quản trị",
  demote: "Thu hồi quyền quản trị",
  reset: "Cấp mã đặt lại mật khẩu",
};
type Action = keyof typeof actions;
function Field({
  name,
  title,
  initial = "",
  hint,
  placeholder,
  numeric = false,
  required = false,
}: {
  name: string;
  title: string;
  initial?: string;
  hint?: string;
  placeholder?: string;
  numeric?: boolean;
  required?: boolean;
}) {
  return (
    <Label className="grid min-w-0 gap-2">
      {title}
      <Input
        className="h-11"
        name={name}
        placeholder={placeholder}
        aria-label={title}
        aria-describedby={hint ? "hint-" + name : undefined}
        autoComplete="off"
        required={required}
        maxLength={name === "tags" ? 500 : name === "code" ? 128 : 150}
        type={numeric ? "number" : "text"}
        min={numeric ? 1 : undefined}
        defaultValue={initial}
      />
      {hint && (
        <span
          id={"hint-" + name}
          className="text-xs leading-normal font-normal text-muted-foreground"
        >
          {hint}
        </span>
      )}
    </Label>
  );
}
function Options({
  choices,
  value,
  select,
}: {
  choices: string[];
  value: string;
  select: (v: string) => void;
}) {
  return (
    <div className={row}>
      {choices.map((item) => (
        <Button
          key={item}
          size="lg"
          variant={item === value ? "secondary" : "outline"}
          aria-pressed={item === value}
          onClick={() => select(item)}
        >
          {item}
        </Button>
      ))}
    </div>
  );
}
function Overview({ data }: { data: Data }) {
  const people = data.accounts.filter((a) => !a.staff);
  const sum = (k: "classes" | "students" | "exams" | "practice") =>
    people.reduce((n, a) => n + a[k], 0);
  const active = people.filter((a) => a.active).length;
  const peak = Math.max(1, ...data.growth.map((g) => g.count));
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          "Giáo viên",
          "Mới hôm nay",
          "Mới tuần này",
          "Mới tháng này",
          "Lớp đang dùng",
          "Học sinh",
          "Đề thi",
          "Bộ ôn tập",
        ].map((label, i) => (
          <div className={panel} key={label}>
            <span className={muted}>{label}</span>
            <strong className="text-3xl tabular-nums">
              {
                [
                  people.length,
                  ...data.recent,
                  sum("classes"),
                  sum("students"),
                  sum("exams"),
                  sum("practice"),
                ][i]
              }
            </strong>
          </div>
        ))}
      </div>
      <Section title="Đăng ký mới trong 14 ngày" icon={Activity}>
        <div className="flex gap-1">
          {data.growth.map((g) => (
            <div
              key={g.date}
              className="flex h-40 min-w-0 flex-1 flex-col items-center justify-end gap-1 text-xs"
              title={g.date + " · " + g.count}
            >
              <span>{g.count}</span>
              <div
                className="min-h-px w-full max-w-10 rounded-t bg-primary"
                style={{ height: (100 * g.count) / peak }}
              />
              <span>{g.date.slice(-2)}</span>
            </div>
          ))}
        </div>
        <p className={muted}>Ngày trong tháng · Giờ Việt Nam</p>
      </Section>
      <Section title="Trạng thái giáo viên" icon={Users}>
        <p>
          {active} đang mở · {people.length - active} bị khóa ·{" "}
          {people.filter((a) => !a.years || !a.classes).length} chưa đủ năm học
          và lớp
        </p>
      </Section>
    </>
  );
}

type Setup = { username: string; secret: string; seconds: number };

function Enrollment({ setup }: { setup: Setup }) {
  const issuer = [
    "localhost",
    "admin.localhost",
    "127.0.0.1",
    "[::1]",
  ].includes(location.hostname)
    ? "Lên Lớp Local"
    : "Lên Lớp";
  const label =
    encodeURIComponent(issuer) + ":" + encodeURIComponent(setup.username);
  const uri =
    "otpauth://totp/" +
    label +
    "?secret=" +
    setup.secret +
    "&issuer=" +
    encodeURIComponent(issuer) +
    "&algorithm=SHA1&digits=6&period=30";
  return (
    <>
      <p className="text-sm">
        Mở Google Authenticator trên điện thoại, nhấn <strong>+</strong> rồi
        chọn <strong>Quét mã QR</strong>.
      </p>
      <QRCodeCanvas
        className="mx-auto max-w-full !h-auto"
        size={212}
        marginSize={4}
        value={uri}
        role="img"
        aria-label="Mã QR thiết lập xác thực hai bước"
      />
      <Collapsible className="min-w-0 text-sm">
        <CollapsibleTrigger className="min-h-11 cursor-pointer font-medium text-primary">
          Không quét được mã QR?
        </CollapsibleTrigger>
        <CollapsibleContent className="break-words">
          <p className="my-2">
            Chọn Nhập khóa thiết lập, đặt tên tài khoản là {issuer} (
            {setup.username}) và chọn loại khóa dựa trên thời gian.
          </p>
          <code className="block select-all break-all rounded-lg bg-muted p-3">
            {setup.secret}
          </code>
        </CollapsibleContent>
      </Collapsible>
      <p className={muted}>
        Nhập mã 6 số từ ứng dụng để hoàn tất. Mã QR có hiệu lực 10 phút từ lúc
        đăng nhập. Không chia sẻ mã QR hoặc khóa thiết lập.
      </p>
    </>
  );
}

export default function AdminPortal({
  user,
  staff,
  loggingOut,
  logoutError,
  logout,
}: {
  user: string;
  staff: boolean;
  loggingOut: boolean;
  logoutError?: string;
  logout: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [page, setPage] = useState(() =>
    adminHost ? (adminPage() ?? "overview") : "overview",
  );
  const [data, setData] = useState<Data>();
  const [verify, setVerify] = useState(false);
  const [setup, setSetup] = useState<Setup>();
  const [loginForSetup, setLoginForSetup] = useState(false);
  useEffect(() => {
    if (!setup) return;
    const timer = window.setTimeout(() => {
      setSetup(undefined);
      setVerify(false);
      setError(
        "Mã QR đã hết hạn. Hãy đăng xuất và đăng nhập lại để nhận mã mới.",
      );
    }, setup.seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [setup]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [secret, setSecret] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Tất cả");
  const [selected, setSelected] = useState<number>();
  const [pending, setPending] = useState<Action>();
  const [confirmation, setConfirmation] = useState("");
  const [unlimited, setUnlimited] = useState(false);
  const title = pages.find((p) => p.id === page)!.label;
  usePageTitle("Quản trị · " + title);
  useEffect(() => {
    if (!adminHost) return;
    const back = () => showPage(adminPage() ?? "overview");
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function navigate(next: string) {
    if (adminHost && page !== next)
      history.pushState(null, "", adminPaths[next]);
    showPage(next);
  }
  function showPage(next: string) {
    setSecret("");
    setSettings(false);
    setPage(next);
    setSelected(undefined);
    setPending(undefined);
    setResult("");
    setError("");
    setQuery("");
    setStatus("Tất cả");
    window.scrollTo(0, 0);
  }
  async function load() {
    const state = await api<
      Data | { verify: true; setup?: Setup; loginForSetup?: boolean }
    >("admin/");
    setLoginForSetup("verify" in state && !!state.loginForSetup);
    setSetup("verify" in state ? state.setup : undefined);
    if ("verify" in state) {
      setData(undefined);
      setVerify(true);
    } else {
      setData(state);
      setVerify(false);
    }
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!data) return;
    const timeout = window.setTimeout(
      () => {
        // The host-bound Django session expires with the second factor.
        if (adminHost) {
          location.reload();
          return;
        }
        setData(undefined);
        setSettings(false);
        setSecret("");
        setPending(undefined);
        setVerify(true);
        setResult("");
      },
      Math.max(0, data.expiresIn * 1000),
    );
    return () => clearTimeout(timeout);
  }, [data]);
  async function run(action: string, id?: number, form?: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    setError("");
    setResult("");
    const body = new FormData(form);
    body.set("action", action);
    if (id) body.set("id", String(id));
    if (action === "create" && unlimited) body.set("unlimited", "yes");
    try {
      const response = await api<{ secret?: string }>("admin/", body);
      if (action === "enroll") {
        setSetup(undefined);
        setVerify(true);
      }
      if (action === "profile") setSettings(false);
      if (response.secret) setSecret(response.secret);
      setPending(undefined);
      if (action === "delete") setSelected(undefined);
      if (action === "create" || action === "note") form?.reset();
      if (action !== "verify") setResult("Đã cập nhật.");
      await load();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && [401, 403].includes(e.status ?? 0)) {
        setData(undefined);
        setSettings(false);
        setPending(undefined);
        setSetup(undefined);
        setVerify(e.status === 401);
      }
    } finally {
      setBusy(false);
    }
  }
  const feedback =
    logoutError || error ? (
      <p role="alert" className="text-destructive">
        {logoutError || error}
      </p>
    ) : result ? (
      <p role="status">{result}</p>
    ) : null;
  function form(
    action: string,
    label: string,
    children?: ReactNode,
    id?: number,
    danger = false,
    blocked = false,
  ) {
    return (
      <form
        className="grid min-w-0 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(action, id, e.currentTarget);
        }}
      >
        {children}
        <Button
          type="submit"
          size="lg"
          variant={danger ? "destructive" : "default"}
          disabled={busy || blocked}
        >
          {label}
        </Button>
      </form>
    );
  }
  const role = data?.root ? "Quản trị cấp cao" : "Quản trị viên";
  const header = (
    <>
      <ThemePicker compact />
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <AccountMenu
        user={data?.accounts.find((a) => a.id === data.me)?.name || user}
        label={staff ? "Tài khoản quản trị" : "Tài khoản giáo viên"}
        role={data ? role : undefined}
        menu={menu}
        setMenu={setMenu}
        disabled={loggingOut}
        onLogout={logout}
      >
        {data && (
          <Button
            variant="ghost"
            className="h-10 justify-start"
            onClick={() => {
              setMenu(false);
              setError("");
              setResult("");
              setSettings(true);
            }}
          >
            <Settings aria-hidden />
            Thiết lập tài khoản
          </Button>
        )}
        {!staff && (
          <Button
            variant="ghost"
            className="h-10 justify-start"
            onClick={() => location.assign("/home")}
          >
            Trang chủ
          </Button>
        )}
      </AccountMenu>
    </>
  );
  if (!data)
    return (
      <AppLayout actions={header}>
        <div className="mx-auto grid max-w-sm gap-4">
          <h1 className="text-2xl font-bold">
            {setup ? "Thiết lập xác thực hai bước" : "Quản trị hệ thống"}
          </h1>
          {setup && <Enrollment setup={setup} />}
          {verify &&
            !setup &&
            (loginForSetup ? (
              <div className="grid gap-3 rounded-xl border bg-card p-4 text-sm">
                <p>
                  Khóa đã được cấp nhưng chưa xác nhận. Đăng nhập lại để quét mã
                  QR hoặc nhập mã 6 số nếu bạn đã thêm khóa vào ứng dụng.
                </p>
                <Button size="lg" variant="outline" onClick={logout}>
                  Đăng nhập lại để quét QR
                </Button>
              </div>
            ) : (
              <p className={muted}>
                Mở ứng dụng xác thực đã liên kết và nhập mã 6 số hiện tại. Mã QR
                chỉ hiển thị khi thiết lập lần đầu.
              </p>
            ))}
          {feedback}
          {verify
            ? form(
                setup ? "enroll" : "verify",
                setup ? "Bật xác thực hai bước" : "Xác thực",
                <Label className="grid gap-2">
                  Mã xác thực hai bước
                  <Input
                    name="otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                  />
                </Label>,
              )
            : !error && "Đang kiểm tra quyền…"}
        </div>
      </AppLayout>
    );
  const account = (id: number) => data.accounts.find((a) => a.id === id);
  const person = selected ? account(selected) : undefined;
  const needsName =
    pending && ["delete", "promote", "demote", "reset"].includes(pending);
  const people = data.accounts.filter(
    (a) =>
      (status === "Tất cả" ||
        (status === "Quản trị"
          ? a.staff
          : !a.staff &&
            (status === "Đang mở"
              ? a.active
              : status === "Cần xác nhận nhóm"
                ? !!a.group && !a.groupId
                : status === "Bị khóa"
                  ? !a.active
                  : !a.years || !a.classes))) &&
      [a.name, a.username, a.school, a.locality, a.group, ...a.tags]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  const tickets = data.entries.filter(
    (e) => e.kind === "feedback" || e.kind === "bug",
  );
  const message = (
    <Textarea
      name="message"
      aria-label="Nội dung"
      required
      maxLength={2000}
      placeholder="Nhập nội dung…"
    />
  );
  const openPerson = (id: number) => {
    if (page !== "people") navigate("people");
    else {
      window.scrollTo(0, 0);
      setResult("");
      setError("");
    }
    setSelected(id);
  };
  const ticket = (item: Entry) => (
    <article key={item.id} className={panel}>
      <Button
        className="max-w-full justify-self-start truncate"
        variant="outline"
        onClick={() => openPerson(item.teacher_id)}
      >
        {account(item.teacher_id)?.username}
      </Button>
      <Message item={item} />
      {!item.reply && form("reply", "Gửi trả lời", message, item.id)}
    </article>
  );
  return (
    <AppLayout
      actions={header}
      navigation={{
        items: pages.filter((p) => p.id !== "notices" || data.root),
        active: page,
        onSelect: navigate,
      }}
    >
      <div className="grid gap-5 [&_button]:cursor-pointer [overflow-wrap:anywhere]">
        <h1 className="text-2xl font-bold">
          {title}
          {person && " · " + person.username}
        </h1>
        <Dialog open={settings} onOpenChange={setSettings}>
          <DialogContent mobileFull>
            <DialogHeader>
              <DialogTitle>Thiết lập tài khoản</DialogTitle>
              <DialogDescription>
                {user} · {role}
              </DialogDescription>
            </DialogHeader>
            {settings && feedback}
            {form(
              "profile",
              "Lưu thay đổi",
              <>
                <Field
                  name="displayName"
                  title="Tên hiển thị"
                  initial={account(data.me)?.name || user}
                  required
                />
                <p className="flex items-center gap-2 text-sm">
                  <ShieldCheck aria-hidden className="size-4" />
                  Đã bật xác thực hai bước
                </p>
              </>,
            )}
          </DialogContent>
        </Dialog>
        {!pending && !settings && feedback && (
          <div className="sticky top-1 z-10 rounded-lg border bg-card p-3">
            {feedback}
          </div>
        )}
        {page === "notices" &&
          (data.root && data.notices ? (
            <AdminNotices
              accounts={data.accounts}
              state={data.notices}
              refresh={load}
            />
          ) : (
            <p role="alert">Chỉ quản trị cấp cao được quản lý thông báo.</p>
          ))}
        {page === "overview" && <Overview data={data} />}
        {page === "people" &&
          (!person ? (
            <>
              <Input
                className="h-11"
                aria-label="Tìm tài khoản"
                placeholder="Tìm theo tên, trường, nhóm hoặc nhãn"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <Options
                choices={[
                  "Tất cả",
                  "Đang mở",
                  "Bị khóa",
                  "Chưa thiết lập",
                  ...(data.accounts.some(
                    (a) => !a.staff && a.group && !a.groupId,
                  )
                    ? ["Cần xác nhận nhóm"]
                    : []),
                  "Quản trị",
                ]}
                value={status}
                select={setStatus}
              />
              <div className={grid}>
                {people.map((a) => (
                  <article key={a.id} className={panel}>
                    <strong>{a.name || a.username}</strong>
                    <p className={muted}>
                      @{a.username} ·{" "}
                      {a.root
                        ? "Quản trị cấp cao"
                        : a.staff
                          ? "Quản trị"
                          : a.active
                            ? "Đang mở"
                            : "Bị khóa"}
                    </p>
                    <p>
                      {a.school || "Chưa nhập trường"} {a.locality}
                    </p>
                    <p>
                      {a.classes} lớp · {a.students} học sinh
                    </p>
                    {(a.group || a.tags.length > 0) && (
                      <p className={muted}>
                        {[a.group, ...a.tags].filter(Boolean).join(" · ")}
                        {a.group && !a.groupId && " · Cần xác nhận nhóm"}
                      </p>
                    )}
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={() => openPerson(a.id)}
                    >
                      Xem tài khoản
                    </Button>
                  </article>
                ))}
                {!people.length && "Không có tài khoản phù hợp."}
              </div>
            </>
          ) : (
            <>
              <Button
                className="justify-self-start"
                variant="outline"
                onClick={() => setSelected(undefined)}
              >
                Danh sách tài khoản
              </Button>
              <Section title="Thông tin tài khoản" icon={Users}>
                <div className="grid gap-3">
                  <strong>
                    {person.name || person.username} ·{" "}
                    {person.active ? "Đang mở" : "Bị khóa"}
                  </strong>
                  <p>
                    {person.school || "Chưa nhập trường"} {person.locality}
                  </p>
                  <p>
                    Đăng ký {when(person.joined)} ·{" "}
                    {person.invite ? "Mã #" + person.invite : "Không dùng mã"}
                  </p>
                  <p>Lần đăng nhập gần nhất · {when(person.last)}</p>
                  {!person.staff && (
                    <p>
                      {!person.years
                        ? "Chưa tạo năm học"
                        : !person.classes
                          ? "Chưa tạo lớp"
                          : "Đã có năm học và lớp"}
                    </p>
                  )}
                  <p>
                    {person.years} năm học · {person.classes} lớp ·{" "}
                    {person.students} học sinh · {person.exams} đề thi ·{" "}
                    {person.practice} bộ ôn tập
                  </p>
                  <div className={row}>
                    {!person.root &&
                      person.id !== data.me &&
                      (
                        [
                          "lock",
                          "unlock",
                          "logout",
                          "reset",
                          "promote",
                          "demote",
                          "delete",
                        ] as Action[]
                      )
                        .filter((k) =>
                          person.staff
                            ? k === "demote" && data.root
                            : k !== "demote" &&
                              (k === "lock"
                                ? person.active
                                : k === "unlock"
                                  ? !person.active
                                  : k === "logout"
                                    ? person.active
                                    : data.root &&
                                      (person.active || k === "delete")),
                        )
                        .map((k) => (
                          <Button
                            key={k}
                            size="lg"
                            variant={
                              ["lock", "delete", "demote"].includes(k)
                                ? "destructive"
                                : "outline"
                            }
                            onClick={() => {
                              setConfirmation("");
                              setPending(k);
                              setError("");
                              setResult("");
                            }}
                          >
                            {actions[k]}
                          </Button>
                        ))}
                  </div>
                </div>
              </Section>
              {!person.staff && (
                <>
                  <Section title="Nhóm và nhãn" icon={Users}>
                    {person.group && !person.groupId && (
                      <p className={muted}>
                        Kiểm tra tên nhóm cũ và thêm địa phương nếu cần, rồi
                        chọn Lưu phân loại để xác nhận.
                      </p>
                    )}
                    {form(
                      "classify",
                      "Lưu phân loại",
                      <div className="grid gap-3 sm:grid-cols-2">
                        <GroupField
                          name="group"
                          groups={data.groups}
                          initial={person.group}
                        />
                        <Field
                          name="tags"
                          title="Nhãn phân loại"
                          placeholder="Ví dụ: Khối 4, Chủ nhiệm"
                          hint="Nhãn giúp tìm và chọn giáo viên khi gửi thông báo. Ngăn cách các nhãn bằng dấu phẩy."
                          initial={person.tags.join(", ")}
                        />
                      </div>,
                      person.id,
                    )}
                  </Section>
                  <Section title="Ghi chú nội bộ" icon={ShieldCheck}>
                    {form("note", "Thêm ghi chú", message, person.id)}
                    {data.entries
                      .filter(
                        (e) => e.kind === "note" && e.teacher_id === person.id,
                      )
                      .map((e) => (
                        <Message key={e.id} item={e} />
                      ))}
                  </Section>
                </>
              )}
              <Section title="Lịch sử hỗ trợ" icon={MessagesSquare}>
                {data.entries.some(
                  (e) => e.teacher_id === person.id && e.kind !== "note",
                )
                  ? data.entries
                      .filter(
                        (e) => e.teacher_id === person.id && e.kind !== "note",
                      )
                      .map((e) => <Message key={e.id} item={e} />)
                  : "Chưa có trao đổi."}
              </Section>
            </>
          ))}
        {page === "codes" && (
          <>
            <Section title="Tạo mã mời" icon={Ticket}>
              {form(
                "create",
                "Tạo mã",
                <>
                  <p className={muted}>
                    Để tạo nhanh, giữ nguyên các giá trị mặc định và chọn{" "}
                    <strong>Tạo mã</strong>. Tên mã, đợt mời, nhóm trường và mã
                    tự đặt đều có thể để trống.
                  </p>
                  <div className={grid + " items-start"}>
                    <Field
                      name="label"
                      title="Tên mã"
                      placeholder="Ví dụ: Giáo viên khối 4"
                      hint="Tên để bạn nhận biết mã trong danh sách."
                    />
                    <Field
                      name="campaign"
                      title="Đợt mời"
                      placeholder="Ví dụ: Học kỳ I 2027"
                      hint="Tên đợt để phân biệt các lần mời giáo viên."
                    />
                    <GroupField
                      key={data.codes.length}
                      groups={data.groups}
                      name="school"
                    />
                    <Field
                      name="code"
                      title="Mã mời tự đặt"
                      placeholder="Để trống để tạo mã ngẫu nhiên"
                      hint="Giáo viên nhập mã này khi đăng ký. Nếu tự đặt, dùng 12–128 ký tự, phân biệt chữ hoa và chữ thường."
                    />
                    <Field
                      name="days"
                      title="Số ngày hiệu lực"
                      numeric
                      initial="90"
                      required
                    />
                    <div className="grid gap-2">
                      <Label className="grid min-w-0 gap-2">
                        Số lượt tối đa
                        <Input
                          name="uses"
                          className="h-11"
                          type="number"
                          min={1}
                          required={!unlimited}
                          disabled={unlimited}
                          defaultValue="50"
                        />
                      </Label>
                      <Label>
                        <Checkbox
                          checked={unlimited}
                          onCheckedChange={(v) => setUnlimited(!!v)}
                        />
                        Không giới hạn lượt
                      </Label>
                    </div>
                  </div>
                </>,
              )}
            </Section>
            <Section title="Mã đã cấp" icon={History}>
              <div className={grid}>
                {!data.codes.length && "Chưa cấp mã mời."}
                {data.codes.map((c) => (
                  <article className={panel} key={c.id}>
                    <strong>
                      #{c.id} {c.label} · {c.state}
                    </strong>
                    {c.campaign && <p>Đợt mời · {c.campaign}</p>}
                    {c.school && <p>Nhóm trường · {c.school}</p>}
                    <p>
                      {c.used} / {c.limit ?? "∞"} lượt · Hết hạn{" "}
                      {when(c.expires)}
                    </p>
                    {data.accounts
                      .filter((a) => a.invite === c.id)
                      .map((a) => (
                        <Button
                          variant="ghost"
                          key={a.id}
                          onClick={() => openPerson(a.id)}
                        >
                          {a.username}
                        </Button>
                      ))}
                    {c.used !== c.limit && (
                      <>
                        <Button
                          variant={c.disabled ? "outline" : "destructive"}
                          size="lg"
                          disabled={busy}
                          onClick={() =>
                            run(c.disabled ? "enable" : "disable", c.id)
                          }
                        >
                          {c.disabled ? "Bật lại mã" : "Tắt mã"}
                        </Button>
                        {form(
                          "extend",
                          "Gia hạn",
                          <Field
                            name="days"
                            title="Thêm số ngày"
                            numeric
                            required
                            initial="30"
                          />,
                          c.id,
                        )}
                      </>
                    )}
                  </article>
                ))}
              </div>
            </Section>
          </>
        )}
        {page === "support" &&
          [false, true].map((done) => (
            <Section
              key={String(done)}
              title={done ? "Đã trả lời" : "Chờ trả lời"}
              icon={MessagesSquare}
              defaultOpen={!done}
            >
              <div className={grid}>
                {tickets.filter((e) => !!e.reply === done).map(ticket)}
                {!tickets.some((e) => !!e.reply === done) &&
                  "Chưa có phản hồi."}
              </div>
            </Section>
          ))}
        {page === "events" && (
          <Section title="500 hoạt động gần nhất" icon={History}>
            <div className="divide-y">
              {data.events.map((event, i) => (
                <div key={i} className="grid gap-1 py-3 text-sm sm:grid-cols-4">
                  <span>{when(event.created)}</span>
                  <span>
                    {account(event.actor)?.username ?? "#" + event.actor}
                  </span>
                  <strong>{event.action}</strong>
                  <span>{event.target}</span>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>
      <Dialog
        open={!!secret}
        onOpenChange={(v) => {
          if (!v) setSecret("");
        }}
      >
        <DialogContent mobileFull>
          <DialogHeader>
            <DialogTitle>
              {page === "codes" ? "Mã mời mới" : "Mã đặt lại dùng một lần"}
            </DialogTitle>
            <DialogDescription>
              Mã chỉ hiển thị lần này.{" "}
              {page === "codes"
                ? "Chỉ chia sẻ cho giáo viên được mời."
                : "Có hiệu lực 15 phút. Xác minh danh tính trước khi gửi riêng."}
            </DialogDescription>
          </DialogHeader>
          <code className="select-all break-all rounded-lg bg-muted p-4">
            {secret}
          </code>
          <Button onClick={() => setSecret("")}>Đã lưu mã</Button>
        </DialogContent>
      </Dialog>
      {person && pending && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) setPending(undefined);
          }}
        >
          <DialogContent mobileFull>
            <DialogHeader>
              <DialogTitle className="break-words">
                {actions[pending]} {pending === "promote" ? "cho" : "·"}{" "}
                {person.username}
              </DialogTitle>
              <DialogDescription>
                {
                  {
                    promote:
                      "Tài khoản này sẽ chuyển từ giáo viên sang quản trị viên và không còn truy cập được lớp học. Dữ liệu lớp vẫn được giữ. Khi đăng nhập lại, người dùng cần quét mã QR để bật xác thực hai bước.",
                    demote:
                      "Tài khoản này sẽ trở lại vai trò giáo viên. Hệ thống sẽ đăng xuất tài khoản trên mọi thiết bị và xóa khóa xác thực quản trị.",
                    delete:
                      "Toàn bộ lớp, học sinh và học liệu của tài khoản này sẽ bị xóa vĩnh viễn.",
                    reset:
                      "Mã đặt lại mật khẩu chỉ dùng được một lần trong 15 phút. Hãy xác minh danh tính trước khi gửi mã.",
                    lock: "Người dùng sẽ bị đăng xuất trên mọi thiết bị và chỉ có thể đăng nhập lại khi bạn mở khóa.",
                    unlock:
                      "Người dùng có thể đăng nhập lại bằng mật khẩu hiện tại.",
                    logout:
                      "Người dùng sẽ cần đăng nhập lại trên mọi thiết bị.",
                  }[pending]
                }
              </DialogDescription>
            </DialogHeader>
            {feedback}
            {form(
              pending,
              actions[pending],
              needsName && (
                <div className="grid min-w-0 gap-2">
                  <Label
                    htmlFor="confirm-account"
                    className="block break-words leading-relaxed"
                  >
                    Nhập <strong>{person.username}</strong> để xác nhận
                  </Label>
                  <Input
                    id="confirm-account"
                    name="confirm"
                    className="h-11"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    required
                  />
                  {confirmation &&
                    !person.username.startsWith(confirmation) && (
                      <p
                        role="alert"
                        className="break-words text-sm text-destructive"
                      >
                        Tên chưa khớp. Hãy nhập đúng “{person.username}”.
                      </p>
                    )}
                </div>
              ),
              person.id,
              pending !== "unlock",
              !!needsName && confirmation !== person.username,
            )}
          </DialogContent>
        </Dialog>
      )}
    </AppLayout>
  );
}

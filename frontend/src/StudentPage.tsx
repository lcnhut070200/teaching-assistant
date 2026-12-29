import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import { ThemePicker } from "./components/shared/ThemePicker";

type Assignment = {
  id: number;
  title: string;
  prompt: string;
  answer?: string;
};
type Access = { join: string; token: string };
async function work({ join, token }: Access, id?: number, answer?: string) {
  const body = new FormData();
  body.set("join", join);
  if (token) body.set("token", token);
  body.set("action", id === undefined ? "read" : "submit");
  if (id !== undefined) {
    body.set("id", String(id));
    body.set("answer", answer?.trim() ?? "");
  }
  return api<{ assignments: Assignment[] }>("work/", body);
}

export default function StudentPage(access: Access) {
  const [items, setItems] = useState<Assignment[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("session/")
      .then(() => work(access))
      .then((result) => {
        if (active) setItems(result.assignments);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [access.join, access.token]);
  return (
    <main className="mx-auto grid max-w-3xl gap-4 p-4 sm:p-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">
          {access.token ? "Bài tập của em" : "Bài tập của lớp"}
        </h1>
        <ThemePicker />
      </header>
      {error ? (
        <Notice tone="error" title="Không mở được bài tập">
          {error}
        </Notice>
      ) : !items ? (
        <p role="status">Đang tải bài tập…</p>
      ) : (
        <>
          <Notice
            tone="info"
            title={access.token ? "Liên kết cá nhân" : "Liên kết chung của lớp"}
          >
            {access.token
              ? "Không chia sẻ liên kết này. Đóng trang khi làm xong trên thiết bị dùng chung."
              : "Em có thể đọc đề tại đây. Hãy mở liên kết riêng giáo viên gửi để nộp bài."}
          </Notice>
          {!items.length && <p>Hiện chưa có bài tập nào.</p>}
          {items.map((a) => (
            <Card key={a.id}>
              <CardHeader>
                <CardTitle>
                  <h2 className="wrap-anywhere">{a.title}</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                <p className="whitespace-pre-wrap wrap-anywhere">{a.prompt}</p>
                {access.token && <Answer access={access} assignment={a} />}
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </main>
  );
}

function Answer({
  access,
  assignment,
}: {
  access: Access;
  assignment: Assignment;
}) {
  const [saved, setSaved] = useState(assignment.answer ?? "");
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = "answer-" + assignment.id;
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !draft.trim()) return;
        setError("");
        setBusy(true);
        try {
          await work(access, assignment.id, draft);
          setSaved(draft.trim());
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Label htmlFor={id}>Bài làm của em</Label>
      <Textarea
        id={id}
        required
        maxLength={10000}
        value={draft}
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        autoComplete="off"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">
          {saved === draft.trim()
            ? saved
              ? "Đã nộp bài"
              : "Chưa nộp bài"
            : "Có thay đổi chưa nộp"}
        </p>
        <Button
          type="submit"
          disabled={busy || !draft.trim() || draft.trim() === saved}
        >
          <Send aria-hidden />
          {busy ? "Đang nộp…" : saved ? "Cập nhật bài nộp" : "Nộp bài"}
        </Button>
      </div>
      {error && (
        <Notice tone="error" title="Chưa nộp được bài">
          {error}
        </Notice>
      )}
    </form>
  );
}

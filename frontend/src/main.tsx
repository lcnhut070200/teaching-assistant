import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useState } from "react";
import { AppLayout } from "./components/layout/AppLayout";
import { ThemePicker, initializeTheme } from "./components/shared/ThemePicker";
import { Button } from "./components/ui/button";
const AuthForm = lazy(() => import("./AuthForm"));
import { FieldError } from "./components/ui/field";
import { api } from "./lib/api";
import LegalPage, { LegalLinks } from "./LegalPage";
const SharedExam = lazy(() => import("./SharedExam"));
const StudentPage = lazy(() => import("./StudentPage"));

import "./styles/tokens.css";

const Workspace = lazy(() => import("./Workspace"));
function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const refresh = () => setHash(location.hash);
    window.addEventListener("hashchange", refresh);
    return () => window.removeEventListener("hashchange", refresh);
  }, []);
  const fragment = new URLSearchParams(hash.slice(1));
  const exam = fragment.get("exam");
  if (exam && location.pathname === "/")
    return (
      <Suspense fallback={<p>Đang tải đề…</p>}>
        <SharedExam key={exam} shareId={exam} />
      </Suspense>
    );
  const join = fragment.get("join");
  if (join && location.pathname === "/")
    return (
      <Suspense fallback={<p role="status">Đang mở bài tập…</p>}>
        <StudentPage
          key={hash}
          focus={Number(fragment.get("focus"))}
          practiceFocus={Number(fragment.get("practice"))}
          join={join}
          token={fragment.get("token") ?? ""}
        />
      </Suspense>
    );
  const legalPath = location.pathname.replace(/^\/+|\/+$/g, "");
  if (
    legalPath === "terms" ||
    legalPath === "privacy" ||
    legalPath === "licenses"
  ) {
    return <LegalPage kind={legalPath} />;
  }
  return <SessionApp />;
}
function SessionApp() {
  const [user, setUser] = useState<string | null>();
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function session(action?: string, body = new FormData()) {
    setBusy(true);
    setError("");
    if (action) body.set("action", action);
    try {
      const result = await api<{ user: string | null }>(
        "session/",
        action ? body : undefined,
      );
      setUser(result.user);
      setRegister(false);
    } catch (e) {
      if (action === "register" || action === "login") throw e;
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void session();
  }, []);
  if (user)
    return (
      <Suspense fallback={<p role="status">Đang mở báo giảng…</p>}>
        <Workspace
          key={user}
          user={user}
          logout={() => void session("logout")}
          loggingOut={busy}
          error={error}
        />
      </Suspense>
    );
  return (
    <>
      <AppLayout actions={<ThemePicker />}>
        {user === undefined ? (
          <div role="status">
            {error ? (
              <>
                <FieldError>{error}</FieldError>
                <Button onClick={() => session()}>Thử lại</Button>
              </>
            ) : (
              "Đang kiểm tra phiên đăng nhập…"
            )}
          </div>
        ) : (
          <Suspense fallback={<p role="status">Đang mở biểu mẫu…</p>}>
            <AuthForm
              key={String(register)}
              register={register}
              switchMode={() => setRegister(!register)}
              submit={(body) => session(register ? "register" : "login", body)}
            />
          </Suspense>
        )}
      </AppLayout>
      {user === null && <LegalLinks />}
    </>
  );
}
initializeTheme();
createRoot(document.getElementById("root")!).render(<App />);

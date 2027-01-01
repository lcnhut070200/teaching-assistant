import { adminHost, adminPage } from "./lib/adminRoutes";
import { appName } from "./Brand";
import { usePageTitle } from "./usePageTitle";
import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useState } from "react";
import { AppLayout } from "./components/layout/AppLayout";
import { ThemePicker, initializeTheme } from "./components/shared/ThemePicker";

const AdminPortal = lazy(() => import("./AdminPortal"));
const AuthForm = lazy(() => import("./AuthForm"));
import { PageState, PageBoundary } from "./PageState";
import { route } from "./routes";
import { api, ApiError } from "./lib/api";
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
  const join = fragment.get("join");
  usePageTitle(
    location.pathname === "/"
      ? exam
        ? "Đề thi được chia sẻ"
        : join
          ? fragment.has("practice")
            ? "Ôn tập"
            : fragment.has("focus")
              ? "Đề thi"
              : "Bài tập học sinh"
          : undefined
      : undefined,
  );
  if (adminHost)
    return adminPage() ? (
      <SessionApp />
    ) : (
      <PageState error={new ApiError("", undefined, 404)} />
    );
  if (exam && location.pathname === "/")
    return (
      <Suspense fallback={<PageState loading="Đang tải đề thi…" />}>
        <SharedExam key={exam} shareId={exam} />
      </Suspense>
    );
  if (join && location.pathname === "/")
    return (
      <Suspense fallback={<PageState loading="Đang mở bài tập…" />}>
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
  if (legalPath && legalPath !== "admin" && !route().page)
    return <PageState error={new ApiError("", undefined, 404)} />;
  return <SessionApp />;
}
function SessionApp() {
  const admin = adminHost || /^\/admin\/?$/.test(location.pathname);
  const [activation, setActivation] = useState(() =>
    admin ? new URLSearchParams(location.hash.slice(1)).get("activate") : null,
  );
  useEffect(() => {
    if (activation) history.replaceState(null, "", adminHost ? "/" : "/admin");
  }, [activation]);
  const [staff, setStaff] = useState(false);
  const [user, setUser] = useState<string | null>();
  const [reset, setReset] = useState(false);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  async function session(action?: string, body = new FormData()) {
    setBusy(true);
    setError(undefined);
    if (action) body.set("action", action);
    try {
      const result = await api<{ user: string | null; staff?: boolean }>(
        "session/",
        action ? body : undefined,
      );
      if (!adminHost && result.staff && location.pathname !== "/admin") {
        history.replaceState(null, "", "/admin");
      }
      if (action === "activate") setActivation(null);
      setStaff(!!result.staff);
      setUser(result.user);
      setRegister(false);
      setReset(false);
    } catch (e) {
      if (action && action !== "logout") throw e;
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void session();
  }, []);
  usePageTitle(
    admin && (activation || user === null)
      ? activation
        ? "Kích hoạt quản trị"
        : "Đăng nhập quản trị"
      : user === null
        ? reset
          ? "Đặt lại mật khẩu"
          : register
            ? "Đăng ký"
            : "Đăng nhập"
        : undefined,
  );
  if (user === undefined)
    return error ? (
      <PageState error={error} retry={() => void session()} />
    ) : (
      <PageState loading="Đang kiểm tra phiên đăng nhập…" />
    );
  if (user && !activation)
    return (
      <Suspense fallback={<PageState loading={`Đang mở ${appName}…`} />}>
        {staff || admin ? (
          <AdminPortal
            user={user}
            staff={staff}
            loggingOut={busy}
            logoutError={error?.message}
            logout={() => void session("logout")}
          />
        ) : (
          <Workspace
            key={user}
            user={user}
            logout={() => void session("logout")}
            loggingOut={busy}
            error={error?.message ?? ""}
          />
        )}
      </Suspense>
    );
  return (
    <>
      <AppLayout actions={<ThemePicker />}>
        <Suspense fallback={<PageState inline loading="Đang mở biểu mẫu…" />}>
          <AuthForm
            key={String(register) + reset + Boolean(activation)}
            admin={admin}
            activation={!!activation}
            reset={reset}
            startReset={admin ? undefined : () => setReset(true)}
            register={register}
            switchMode={() => {
              if (activation) setActivation(null);
              else if (reset) setReset(false);
              else setRegister(!register);
            }}
            submit={(body, recovery) => {
              if (activation) body.set("token", activation);
              return session(
                activation
                  ? "activate"
                  : admin
                    ? "admin-login"
                    : reset
                      ? recovery
                        ? "recover"
                        : "reset"
                      : register
                        ? "register"
                        : "login",
                body,
              );
            }}
          />
        </Suspense>
      </AppLayout>
      {!adminHost && user === null && <LegalLinks />}
    </>
  );
}
initializeTheme();
createRoot(document.getElementById("root")!).render(
  <PageBoundary>
    <App />
  </PageBoundary>,
);

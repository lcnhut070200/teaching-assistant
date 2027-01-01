import { Component, type ReactNode } from "react";
import {
  BookOpen,
  House,
  RefreshCw,
  LoaderCircle,
  LockKeyhole,
  Search,
  WifiOff,
  ServerCrash,
  LogIn,
  Clock3,
} from "lucide-react";
import { Button, buttonVariants } from "./components/ui/button";
import { ApiError } from "./lib/api";
import { usePageTitle } from "./usePageTitle";
import { cn } from "./lib/utils";

const screens = {
  400: [
    Search,
    "Liên kết không hợp lệ",
    "Hãy kiểm tra địa chỉ hoặc yêu cầu người gửi cung cấp liên kết mới.",
  ],
  401: [
    LogIn,
    "Phiên đăng nhập đã hết hạn",
    "Đăng nhập lại để tiếp tục làm việc với tài khoản của bạn.",
  ],
  403: [
    LockKeyhole,
    "Bạn chưa có quyền truy cập",
    "Kiểm tra tài khoản đang dùng. Nếu được chia sẻ liên kết, hãy nhờ người gửi kiểm tra quyền truy cập.",
  ],
  404: [
    Search,
    "Không tìm thấy trang",
    "Liên kết có thể đã thay đổi hoặc nội dung đã bị xóa. Hãy kiểm tra lại địa chỉ trang.",
  ],
  429: [
    Clock3,
    "Vui lòng đợi một chút",
    "Có quá nhiều yêu cầu trong thời gian ngắn. Hãy thử lại sau ít phút.",
  ],
  500: [
    ServerCrash,
    "Không thể tải trang",
    "Hệ thống đang gặp sự cố. Hãy thử lại sau ít phút.",
  ],
  503: [
    Clock3,
    "Dịch vụ tạm gián đoạn",
    "Hệ thống hiện chưa sẵn sàng. Hãy quay lại sau ít phút.",
  ],
  0: [
    WifiOff,
    "Không thể kết nối",
    "Kiểm tra kết nối mạng rồi thử lại để tiếp tục.",
  ],
} as const;

export function PageState({
  loading,
  error,
  retry,
  inline = false,
}: {
  loading?: string;
  error?: unknown;
  retry?: () => void;
  inline?: boolean;
}) {
  const status = error instanceof ApiError ? (error.status ?? 500) : 500;
  const [Icon, title, description] =
    screens[status as keyof typeof screens] ?? screens[500];
  const backHome = status === 403 || status === 404;
  const Frame = inline ? "section" : "main";
  usePageTitle(!inline && !loading ? title : undefined);
  return (
    <Frame
      className={cn(
        "grid place-items-center text-center",
        inline ? "min-h-60 py-6" : "min-h-dvh bg-background px-5 py-12",
      )}
    >
      <div className="grid w-full max-w-md justify-items-center gap-5">
        {!inline && (
          <div className="mb-2 flex items-center gap-2 font-semibold">
            <span className="rounded-lg bg-primary p-1.5 text-primary-foreground">
              <BookOpen className="size-5" aria-hidden />
            </span>
            Sổ dạy học
          </div>
        )}
        {loading ? (
          <div
            role="status"
            data-page-loading
            className="grid justify-items-center gap-4"
          >
            <div
              aria-hidden
              className="flex h-20 items-center gap-2 rounded-2xl border bg-card px-5 shadow-sm"
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  style={{ animationDelay: i * 150 + "ms" }}
                  className={cn(
                    "w-2.5 rounded-sm motion-safe:animate-pulse",
                    i === 4
                      ? "h-10 rotate-12 bg-primary/60"
                      : i % 2
                        ? "h-12 bg-primary"
                        : "h-9 bg-primary/35",
                  )}
                />
              ))}
            </div>
            <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <LoaderCircle
                aria-hidden
                className="size-4 text-primary motion-safe:animate-spin"
              />
              {loading}
            </p>
          </div>
        ) : (
          <>
            <div
              aria-hidden
              className="relative isolate flex h-32 w-52 items-center justify-center"
            >
              <span className="absolute -z-10 h-24 w-36 -rotate-12 rounded-2xl border border-primary/20 bg-primary/10" />
              <span className="absolute -z-10 h-24 w-36 rotate-6 rounded-2xl border bg-card shadow-sm" />
              <Icon className="size-11 text-primary" strokeWidth={1.6} />
              {!!status && (
                <span className="absolute right-4 bottom-2 rounded-lg bg-primary px-3 py-1 text-sm font-semibold tracking-wider text-primary-foreground">
                  {status}
                </span>
              )}
            </div>
            <div role="alert" className="grid gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-balance">
                {title}
              </h1>
              <p className="text-sm leading-6 text-pretty text-muted-foreground">
                {error instanceof ApiError &&
                [400, 404].includes(status) &&
                error.message
                  ? error.message
                  : description}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <a
                href="/home"
                className={buttonVariants({
                  variant: backHome ? "default" : "outline",
                  size: "lg",
                })}
              >
                <House aria-hidden />
                Về trang chủ
              </a>
              {status !== 404 && (
                <Button
                  size="lg"
                  variant={backHome ? "outline" : "default"}
                  onClick={() =>
                    status === 401 || !retry ? location.reload() : retry()
                  }
                >
                  <RefreshCw aria-hidden />
                  {status === 401 ? "Đăng nhập lại" : "Thử lại"}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </Frame>
  );
}

export class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <PageState /> : this.props.children;
  }
}

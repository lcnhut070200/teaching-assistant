import { slogan } from "./Brand";
import { useState, type ComponentProps } from "react";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { Eye, EyeOff } from "lucide-react";
import { ApiError } from "./lib/api";
import { Button } from "./components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardDescription,
} from "./components/ui/card";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldError,
  FieldDescription,
} from "./components/ui/field";
import { Input } from "./components/ui/input";
import {
  InputGroup,
  InputGroupInput,
  InputGroupButton,
  InputGroupAddon,
} from "./components/ui/input-group";
import { Checkbox } from "./components/ui/checkbox";
import { LEGAL_VERSION } from "./legalVersion";

const username = z
  .string()
  .trim()
  .min(1, "Nhập tên đăng nhập.")
  .max(150, "Tên đăng nhập tối đa 150 ký tự.");
const password = z.string().min(1, "Nhập mật khẩu.");
const login = z.object({
  username,
  password,
  confirm: z.string(),
  code: z.string(),
  consent: z.string(),
});
const registration = login
  .extend({
    username: username.regex(
      /^[\p{L}\p{N}_@.+-]+$/u,
      "Chỉ dùng chữ, số và các ký tự @ . + - _",
    ),
    password: password
      .min(8, "Mật khẩu cần ít nhất 8 ký tự.")
      .regex(/\D/, "Mật khẩu không được chỉ gồm chữ số."),
    confirm: z.string().min(1, "Nhập lại mật khẩu."),
    code: z.string().trim().min(1, "Nhập mã mời."),
    consent: z.string().refine((value) => value === LEGAL_VERSION, {
      message: "Bạn cần đồng ý với Điều khoản sử dụng và Chính sách bảo mật.",
    }),
  })
  .refine((v) => !v.confirm || v.confirm === v.password, {
    path: ["confirm"],
    message: "Mật khẩu xác nhận chưa khớp.",
  });
const labels = {
  username: "Tên đăng nhập",
  password: "Mật khẩu",
  confirm: "Xác nhận mật khẩu",
  code: "Mã mời",
} as const;
type Name = keyof typeof labels;

export function PasswordInput(props: ComponentProps<typeof Input>) {
  const [visible, toggle] = useState(false);
  return (
    <InputGroup>
      <InputGroupInput {...props} type={visible ? "text" : "password"} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          type="button"
          size="icon-xs"
          aria-label={
            (visible ? "Ẩn " : "Hiện ") +
            (props.id === "confirm" ? "mật khẩu xác nhận" : "mật khẩu")
          }
          onClick={() => toggle(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

type Props = {
  admin?: boolean;
  activation?: boolean;
  register: boolean;
  reset?: boolean;
  startReset?: () => void;
  switchMode: () => void;
  submit: (body: FormData, recovery?: boolean) => Promise<void>;
};
export default function AuthForm({
  admin,
  activation,
  reset,
  startReset,
  register,
  switchMode,
  submit,
}: Props) {
  const [backup, setBackup] = useState(false);
  const recovery = reset && !backup;
  const title = activation
    ? "Kích hoạt quản trị"
    : admin
      ? "Đăng nhập quản trị"
      : reset
        ? "Đặt lại mật khẩu"
        : register
          ? "Đăng ký"
          : "Đăng nhập";
  const names: Name[] = activation
    ? ["password", "confirm"]
    : register || reset
      ? ["username", "password", "confirm", "code"]
      : ["username", "password"];
  const schema =
    activation || reset
      ? login
          .extend({
            code: activation
              ? z.string()
              : recovery
                ? z
                    .string()
                    .trim()
                    .regex(/^\d{6}$/, "Nhập mã 6 số từ ứng dụng.")
                : z.string().trim().min(1, "Nhập mã đặt lại."),
            password: z.string().min(8, "Nhập ít nhất 8 ký tự."),
          })
          .refine((v) => v.password === v.confirm, {
            path: ["confirm"],
            message: "Mật khẩu xác nhận chưa khớp.",
          })
      : register
        ? registration
        : login;
  const [failure, setFailure] = useState<ApiError>();
  const form = useForm({
    defaultValues: {
      username: activation ? "admin" : "",
      password: "",
      confirm: "",
      code: "",
      consent: "",
    },
    validators: { onChange: schema },
    onSubmitInvalid: () =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>("form [aria-invalid=true]")
          ?.focus(),
      ),
    onSubmit: async ({ value }) => {
      const body = new FormData();
      for (const key of names) if (key !== "confirm") body.set(key, value[key]);
      if (register) body.set("consent", value.consent);
      try {
        await submit(body, recovery);
      } catch (e) {
        const err =
          e instanceof ApiError ? e : new ApiError((e as Error).message);
        setFailure(err);
        if (err.field)
          requestAnimationFrame(() =>
            document.getElementById(err.field!)?.focus(),
          );
      }
    },
  });
  return (
    <Card className="mx-auto max-w-sm [--card-spacing:--spacing(6)]">
      <CardHeader>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <CardDescription>
          {activation
            ? "Đặt mật khẩu cho tài khoản admin. Tiếp theo, quét mã QR để bật xác thực hai bước."
            : admin
              ? "Dành riêng cho quản trị viên Lên Lớp."
              : reset
                ? recovery
                  ? "Nhập mật khẩu mới và mã 6 số từ ứng dụng xác thực đã liên kết."
                  : "Nhập mã do quản trị viên cấp trong 15 phút. Sau khi đặt lại, hãy liên kết lại ứng dụng xác thực."
                : register
                  ? "Dùng mã mời để tạo tài khoản giáo viên."
                  : slogan}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.state.isSubmitting) {
              setFailure(undefined);
              void form.handleSubmit();
            }
          }}
        >
          <form.Subscribe
            selector={(s) => [s.submissionAttempts, s.isSubmitting] as const}
          >
            {([attempts, busy]) => (
              <FieldGroup>
                {names.map((name) => (
                  <form.Field key={name} name={name}>
                    {(field) => {
                      const meta = field.state.meta;
                      const message =
                        failure?.field === name
                          ? failure.message
                          : meta.isBlurred || attempts > 0
                            ? meta.errors[0]?.message
                            : undefined;
                      const hint = register && name === "password";
                      const secret = name === "password" || name === "confirm";
                      const Control = secret ? PasswordInput : Input;
                      return (
                        <Field data-invalid={!!message}>
                          <FieldLabel htmlFor={name}>
                            {reset && name === "code"
                              ? recovery
                                ? "Mã xác thực 6 số"
                                : "Mã đặt lại"
                              : (reset || activation) && name === "password"
                                ? "Mật khẩu mới"
                                : labels[name]}
                          </FieldLabel>
                          <Control
                            id={name}
                            name={name}
                            required
                            readOnly={busy}
                            inputMode={
                              name === "code" && recovery
                                ? "numeric"
                                : undefined
                            }
                            maxLength={name === "username" ? 150 : undefined}
                            autoComplete={
                              secret
                                ? register || reset || activation
                                  ? "new-password"
                                  : "current-password"
                                : name === "username"
                                  ? "username"
                                  : "off"
                            }
                            value={field.state.value}
                            onBlur={() => {
                              field.handleBlur();
                              void field.validate("change");
                            }}
                            onChange={(e) => {
                              if (!failure?.field || failure.field === name)
                                setFailure(undefined);
                              field.handleChange(e.target.value);
                            }}
                            aria-invalid={!!message}
                            aria-describedby={
                              [
                                hint ? "password-help" : "",
                                message ? name + "-error" : "",
                              ]
                                .filter(Boolean)
                                .join(" ") || undefined
                            }
                          />
                          {hint && (
                            <FieldDescription id="password-help">
                              Dùng ít nhất 8 ký tự. Tránh mật khẩu phổ biến, chỉ
                              gồm số hoặc quá giống tên đăng nhập.
                            </FieldDescription>
                          )}
                          {message && (
                            <FieldError id={name + "-error"}>
                              {message}
                            </FieldError>
                          )}
                        </Field>
                      );
                    }}
                  </form.Field>
                ))}
                {register && (
                  <form.Field name="consent">
                    {(field) => {
                      const message =
                        failure?.field === "consent"
                          ? failure.message
                          : field.state.meta.isBlurred || attempts > 0
                            ? field.state.meta.errors[0]?.message
                            : undefined;
                      return (
                        <Field data-invalid={!!message}>
                          <FieldLabel htmlFor="consent">
                            <Checkbox
                              id="consent"
                              name="consent"
                              aria-required="true"
                              disabled={busy}
                              onBlur={field.handleBlur}
                              checked={field.state.value === LEGAL_VERSION}
                              onCheckedChange={(checked) => {
                                if (failure?.field === "consent")
                                  setFailure(undefined);
                                field.handleChange(
                                  checked === true ? LEGAL_VERSION : "",
                                );
                                void field.validate("change");
                              }}
                              aria-invalid={!!message}
                              aria-describedby={
                                message ? "consent-error" : undefined
                              }
                            />
                            <span>
                              Tôi đồng ý với{" "}
                              <a
                                className="underline"
                                href="/terms"
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Điều khoản sử dụng
                              </a>{" "}
                              và{" "}
                              <a
                                className="underline"
                                href="/privacy"
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Chính sách bảo mật
                              </a>
                              .
                            </span>
                          </FieldLabel>
                          {message && (
                            <FieldError id="consent-error">
                              {message}
                            </FieldError>
                          )}
                        </Field>
                      );
                    }}
                  </form.Field>
                )}
                {!failure?.field && <FieldError>{failure?.message}</FieldError>}
                <Button size="lg" type="submit" disabled={busy}>
                  {busy
                    ? "Đang xử lý…"
                    : admin && !activation
                      ? "Đăng nhập"
                      : title}
                </Button>
              </FieldGroup>
            )}
          </form.Subscribe>
        </form>
        {(!admin || activation) && (
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(busy) => (
              <div className="mt-3 flex flex-wrap justify-center gap-x-2">
                {reset && (
                  <Button
                    disabled={busy}
                    variant="ghost"
                    className="min-h-11 w-full"
                    onClick={() => {
                      setBackup(!backup);
                      setFailure(undefined);
                      form.reset({ ...form.state.values, code: "" });
                    }}
                  >
                    {recovery
                      ? "Dùng mã do quản trị viên cấp"
                      : "Dùng ứng dụng xác thực"}
                  </Button>
                )}
                <Button
                  className="min-h-11"
                  variant="link"
                  disabled={busy}
                  onClick={switchMode}
                >
                  {activation || register || reset
                    ? "Quay lại đăng nhập"
                    : "Đăng ký"}
                </Button>
                {!register && !reset && startReset && (
                  <Button
                    disabled={busy}
                    className="min-h-11"
                    variant="link"
                    onClick={startReset}
                  >
                    Quên mật khẩu
                  </Button>
                )}
              </div>
            )}
          </form.Subscribe>
        )}
      </CardContent>
    </Card>
  );
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly field?: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
export async function request(path: string, body?: FormData) {
  const csrf =
    document.cookie.match(/(?:^|; )__Host-csrftoken=([^;]+)/)?.[1] ??
    document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] ??
    "";
  const response = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "X-CSRFToken": csrf },
          body,
        }
      : {},
  ).catch(() => {
    throw new ApiError("Không thể kết nối máy chủ. Hãy thử lại.", undefined, 0);
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new ApiError(
      result?.error ??
        (response.status === 401
          ? "Phiên đã hết hạn. Hãy tải lại trang."
          : "Không thể xử lý yêu cầu."),
      result?.field,
      response.status,
    );
  }
  return response;
}
export async function api<T>(path: string, body?: FormData): Promise<T> {
  return (await request(path, body)).json();
}

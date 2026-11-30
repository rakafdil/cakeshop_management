import axios, { AxiosError, type AxiosRequestConfig } from "axios";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

let csrfToken =
  typeof window !== "undefined" ? window.sessionStorage.getItem("ck_csrf") ?? undefined : undefined;

export function setCsrfToken(token: string | undefined) {
  csrfToken = token;
  if (typeof window === "undefined") return;
  if (token) window.sessionStorage.setItem("ck_csrf", token);
  else window.sessionStorage.removeItem("ck_csrf");
}

const rawApiUrl = import.meta.env["VITE_API_URL"]?.trim().replace(/\/+$/, "");
const apiBaseUrl = rawApiUrl
  ? rawApiUrl.endsWith("/api")
    ? rawApiUrl
    : `${rawApiUrl}/api`
  : import.meta.env.DEV
    ? "http://localhost:4000/api"
    : "/api";

export const http = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  timeout: 30_000,
  xsrfCookieName: "ck_csrf",
  xsrfHeaderName: "x-csrf-token",
  adapter: "fetch",
});

http.interceptors.request.use((config) => {
  if (
    typeof window !== "undefined" &&
    config.method &&
    !["get", "head", "options"].includes(config.method.toLowerCase())
  ) {
    const cookieToken = document.cookie
      .split("; ")
      .find((cookie) => cookie.startsWith("ck_csrf="))
      ?.slice("ck_csrf=".length);
    const token = csrfToken ?? cookieToken;
    if (token) config.headers.set("x-csrf-token", decodeURIComponent(token));
  }
  return config;
});

http.interceptors.response.use(
  (res) => res,
  async (
    err: AxiosError<{
      message?: string;
      code?: string;
      errors?: Record<string, string>;
      error?: { code?: string; message?: string; details?: unknown };
    }>,
  ) => {
    if (err.response) {
      const { status, data } = err.response;
      const nested = data?.error;
      const code = nested?.code ?? data?.code;

      if (
        status === 403 &&
        code === "CSRF_FAILED" &&
        err.config &&
        !(err.config as AxiosRequestConfig & { _csrfRetried?: boolean })._csrfRetried
      ) {
        try {
          const me = await http.get<{ csrfToken?: string | null }>("/auth/me");
          const nextToken = me.data.csrfToken;
          if (nextToken) {
            setCsrfToken(nextToken);
            const retryConfig = err.config as AxiosRequestConfig & { _csrfRetried?: boolean };
            retryConfig._csrfRetried = true;
            retryConfig.headers = {
              ...(retryConfig.headers ?? {}),
              "x-csrf-token": nextToken,
            };
            return http.request(retryConfig);
          }
        } catch {
          // jatuh ke error asli
        }
      }

      if (
        status === 401 &&
        typeof window !== "undefined" &&
        !location.pathname.startsWith("/login")
      ) {
        location.assign("/login");
      }
      const details = nested?.details;
      const fields =
        data?.errors ??
        (details &&
        typeof details === "object" &&
        !Array.isArray(details) &&
        Object.values(details).every((v) => typeof v === "string")
          ? (details as Record<string, string>)
          : undefined);
      const message =
        nested?.message ??
        data?.message ??
        (status >= 500 ? "Terjadi kesalahan pada server" : "Permintaan gagal");
      return Promise.reject(new ApiError(status, message, code, fields));
    }
    const msg =
      err.code === "ECONNABORTED"
        ? "Server terlalu lama merespons"
        : "Tidak bisa terhubung ke server";
    return Promise.reject(new ApiError(0, msg));
  },
);

const apiOrigin = apiBaseUrl.startsWith("http")
  ? apiBaseUrl.replace(/\/api$/, "")
  : "";

export function resolveApiAssetUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith("data:") || pathOrUrl.startsWith("blob:")) {
    return pathOrUrl;
  }
  return apiOrigin && pathOrUrl.startsWith("/") ? `${apiOrigin}${pathOrUrl}` : pathOrUrl;
}

/** Helper: langsung kembalikan `data`. */
export const api = {
  get: <T>(url: string, config?: AxiosRequestConfig) =>
    http.get<T>(url, config).then((r) => r.data),
  post: <T>(url: string, body?: unknown, config?: AxiosRequestConfig) =>
    http.post<T>(url, body, config).then((r) => r.data),
  patch: <T>(url: string, body?: unknown, config?: AxiosRequestConfig) =>
    http.patch<T>(url, body, config).then((r) => r.data),
  delete: <T>(url: string, config?: AxiosRequestConfig) =>
    http.delete<T>(url, config).then((r) => r.data),
};

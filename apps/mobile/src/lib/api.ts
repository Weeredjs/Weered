import { API_BASE } from "./config";
import { checkSession } from "./session";
import { getAuthToken } from "./storage";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type FetchOptions = Omit<RequestInit, "body"> & { body?: unknown; auth?: boolean };

export async function api<T = unknown>(path: string, opts: FetchOptions = {}): Promise<T> {
  const { body, auth = true, headers: hdrs, ...rest } = opts;
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(hdrs as Record<string, string> | undefined),
  };
  if (body !== undefined && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  const token = auth ? getAuthToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    // The saved sign-in is the app's only one. The phone also keeps the cookies
    // the server sets, and went on sending them after signing out.
    credentials: "omit",
    headers,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!res.ok) {
    if (res.status === 401) checkSession(token);
    const message =
      (parsed as any)?.error || (parsed as any)?.message || res.statusText || "Request failed";
    throw new ApiError(res.status, message, parsed);
  }
  return parsed as T;
}

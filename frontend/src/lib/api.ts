export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export type SessionUser = {
  id: string;
  email: string;
  full_name: string;
  role: string;
  patient_id?: string | null;
};

export type Patient = {
  id: string;
  full_name: string;
  birth_date?: string | null;
  diagnosis_notes: string[];
  limitations: string[];
};

export type TokenPair = {
  access_token: string;
  refresh_token: string;
  user: SessionUser;
};

export class ApiError extends Error {
  status?: number;
  detail?: unknown;

  constructor(message: string, status?: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function userMessageForError(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return "Сессия истекла. Войдите снова, чтобы продолжить.";
  }
  if (error instanceof TypeError) {
    return "Не удалось подключиться. Проверьте интернет и попробуйте ещё раз.";
  }
  return "Не удалось загрузить данные. Попробуйте ещё раз.";
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: "Неизвестная ошибка" }));
    console.warn("API request failed", { path, status: response.status, detail: body.detail });
    throw new ApiError(body.detail ?? "Запрос не выполнен", response.status, body.detail);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function saveSession(tokens: TokenPair) {
  localStorage.setItem("rehabbridge_session", JSON.stringify(tokens));
}

export function loadSession(): TokenPair | null {
  const raw = localStorage.getItem("rehabbridge_session");
  if (!raw) return null;
  try { return JSON.parse(raw) as TokenPair; } catch { return null; }
}

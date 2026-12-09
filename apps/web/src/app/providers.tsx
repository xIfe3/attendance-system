"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type {
  LecturerRegistrationRequest,
  LoginRequest,
  LoginResponse,
  RegistrationResponse,
  StudentRegistrationRequest,
  User,
  UserRole,
} from "@app/shared";
import { attendanceDb } from "./offline-attendance";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";
const STORAGE_KEY = "gou-attendance-auth";

interface StoredAuth {
  accessToken: string;
  user: User;
}

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  login: (request: LoginRequest) => Promise<User>;
  registerStudent: (
    request: StudentRegistrationRequest,
  ) => Promise<RegistrationResponse>;
  registerLecturer: (
    request: LecturerRegistrationRequest,
  ) => Promise<RegistrationResponse>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function dashboardPath(role: UserRole): string {
  if (role === "student") {
    return "/student";
  }
  return role === "admin" ? "/admin" : "/lecturer";
}

async function submitRegistration(
  path: string,
  request: StudentRegistrationRequest | LecturerRegistrationRequest,
): Promise<RegistrationResponse> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (
    !response.ok ||
    !payload ||
    typeof payload !== "object" ||
    !("status" in payload) ||
    payload.status !== "pending" ||
    !("message" in payload) ||
    typeof payload.message !== "string"
  ) {
    const errorPayload = payload as { error?: { message?: string } } | null;
    throw new Error(
      errorPayload?.error?.message ?? "Unable to submit registration.",
    );
  }
  return payload as RegistrationResponse;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) {
          return null;
        }

        try {
          const auth = JSON.parse(stored) as StoredAuth;
          if (active) {
            setUser(auth.user);
          }
          return auth;
        } catch {
          localStorage.removeItem(STORAGE_KEY);
          return null;
        }
      })
      .then((auth) => {
        if (!auth) {
          return;
        }
        return fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${auth.accessToken}` },
        }).then(async (response) => {
          if (response.status === 401 || response.status === 403) {
            localStorage.removeItem(STORAGE_KEY);
            if (active) {
              setUser(null);
            }
            return;
          }
          if (!response.ok) {
            return;
          }
          const currentUser = (await response.json()) as User;
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              accessToken: auth.accessToken,
              user: currentUser,
            }),
          );
          if (active) {
            setUser(currentUser);
          }
        });
      })
      .catch(() => {
        // Keep the cached identity so the offline shell remains available.
      })
      .finally(() => {
        if (active) {
          setReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (request: LoginRequest): Promise<User> => {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    const payload = (await response.json()) as
      | LoginResponse
      | {
          error?: { message?: string };
        };
    if (!response.ok || !("accessToken" in payload)) {
      throw new Error(
        "error" in payload && payload.error?.message
          ? payload.error.message
          : "Unable to sign in. Check your details and try again.",
      );
    }

    const auth: StoredAuth = {
      accessToken: payload.accessToken,
      user: payload.user,
    };
    await attendanceDb.auth.delete("current");
    localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
    setUser(payload.user);
    return payload.user;
  }, []);

  const registerStudent = useCallback(
    (request: StudentRegistrationRequest) =>
      submitRegistration("/auth/register/student", request),
    [],
  );

  const registerLecturer = useCallback(
    (request: LecturerRegistrationRequest) =>
      submitRegistration("/auth/register/lecturer", request),
    [],
  );

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, ready, login, registerStudent, registerLecturer, logout }),
    [user, ready, login, registerStudent, registerLecturer, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}

export function useRequireRole(role: UserRole) {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!ready) {
      return;
    }
    if (!user) {
      router.replace("/login");
    } else if (role === "admin" && user.role !== role) {
      router.replace(dashboardPath(user.role));
    } else if (role === "student" && user.role !== role) {
      router.replace(dashboardPath(user.role));
    } else if (
      role === "lecturer" &&
      user.role !== role &&
      user.role !== "admin"
    ) {
      router.replace(dashboardPath(user.role));
    }
  }, [ready, user, role, router]);

  return { user, ready };
}

export function getAccessToken(): string | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    return null;
  }
  try {
    return (JSON.parse(stored) as StoredAuth).accessToken;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

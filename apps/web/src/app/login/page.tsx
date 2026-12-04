"use client";

import { ArrowRight, Eye, EyeSlash, GraduationCap, LockKey, UserCircle } from "@phosphor-icons/react";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../providers";
import { UniversityBrand } from "../university-brand";

type LoginMode = "student" | "staff";

export default function LoginPage() {
  const { user, ready, login, logout } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>("student");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (ready && user) {
      router.replace(user.role === "student" ? "/student" : "/lecturer");
    }
  }, [ready, user, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const signedInUser = await login({ identifier: identifier.trim(), password });
      if (
        (mode === "student" && signedInUser.role !== "student") ||
        (mode === "staff" && signedInUser.role === "student")
      ) {
        logout();
        throw new Error(
          mode === "student"
            ? "Use the Staff sign-in option for this account."
            : "Use the Student sign-in option for this account.",
        );
      }
      router.replace(
        signedInUser.role === "student" ? "/student" : "/lecturer",
      );
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Unable to sign in. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function changeMode(nextMode: LoginMode) {
    setMode(nextMode);
    setIdentifier("");
    setError("");
  }

  return (
    <main className="login-layout">
      <section className="login-story" aria-label="About GOU Attendance">
        <Image
          alt=""
          className="login-story-image"
          fill
          loading="eager"
          sizes="50vw"
          src="/gou-campus-entrance.webp"
        />
        <UniversityBrand className="login-brand" />
        <div className="story-copy">
          <p className="eyebrow">A better way to take attendance</p>
          <h1>Class time, well accounted for.</h1>
          <p>
            Sign in to manage your classes or check in to a session. Your
            attendance experience is built for campus connectivity.
          </p>
        </div>
        <div className="story-foot">
          <span>Reliable class records</span>
          <span>Designed for campus</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-form-wrap">
          <UniversityBrand className="mobile-brand" />
          <p className="eyebrow">Welcome back</p>
          <h2>Sign in to continue</h2>
          <p className="form-intro">Choose your account type to get started.</p>

          <div className="login-tabs" role="tablist" aria-label="Account type">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "student"}
              className={mode === "student" ? "login-tab active" : "login-tab"}
              onClick={() => changeMode("student")}
            >
              <GraduationCap size={19} />
              Student
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "staff"}
              className={mode === "staff" ? "login-tab active" : "login-tab"}
              onClick={() => changeMode("staff")}
            >
              <UserCircle size={19} />
              Staff
            </button>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <label htmlFor="identifier">
              {mode === "student" ? "Matriculation number" : "University email"}
            </label>
            <div className="input-wrap">
              <UserCircle size={19} aria-hidden="true" />
              <input
                autoComplete={mode === "student" ? "username" : "email"}
                id="identifier"
                name="identifier"
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder={
                  mode === "student" ? "e.g. GO/00001/CSC" : "name@gouni.edu.ng"
                }
                required
                type={mode === "student" ? "text" : "email"}
                value={identifier}
              />
            </div>

            <div className="password-label-row">
              <label htmlFor="password">Password</label>
            </div>
            <div className="input-wrap">
              <LockKey size={19} aria-hidden="true" />
              <input
                autoComplete="current-password"
                id="password"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
                type={showPassword ? "text" : "password"}
                value={password}
              />
              <button
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                type="button"
              >
                {showPassword ? <EyeSlash size={19} /> : <Eye size={19} />}
              </button>
            </div>

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <button
              className="button button-primary sign-in-button"
              disabled={submitting}
              type="submit"
            >
              {submitting ? "Signing in..." : "Sign in"}
              {!submitting && <ArrowRight size={19} weight="bold" />}
            </button>
          </form>

          <p className="login-help">
            Need help signing in? Contact your department administrator.
          </p>
        </div>
        <footer className="login-footer">
          <span>Godfrey Okoye University</span>
          <span>Attendance portal</span>
        </footer>
      </section>
    </main>
  );
}

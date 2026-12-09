"use client";

import {
  ArrowRight,
  Eye,
  EyeSlash,
  GraduationCap,
  LockKey,
  UserCircle,
} from "@phosphor-icons/react";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../providers";
import { UniversityBrand } from "../university-brand";

type LoginMode = "student" | "staff";
type AuthIntent = "sign-in" | "register";

export default function LoginPage() {
  const { user, ready, login, registerStudent, registerLecturer, logout } =
    useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>("student");
  const [intent, setIntent] = useState<AuthIntent>("sign-in");
  const [identifier, setIdentifier] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [registrationMessage, setRegistrationMessage] = useState("");

  useEffect(() => {
    if (ready && user) {
      router.replace(
        user.role === "student"
          ? "/student"
          : user.role === "admin"
            ? "/admin"
            : "/lecturer",
      );
    }
  }, [ready, user, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (intent === "register") {
        const result =
          mode === "student"
            ? await registerStudent({
                matricNo: identifier.trim(),
                fullName: fullName.trim(),
                password,
              })
            : await registerLecturer({
                email: identifier.trim(),
                fullName: fullName.trim(),
                password,
              });
        setRegistrationMessage(result.message);
        setPassword("");
        return;
      }

      const signedInUser = await login({
        identifier: identifier.trim(),
        password,
      });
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
        signedInUser.role === "student"
          ? "/student"
          : signedInUser.role === "admin"
            ? "/admin"
            : "/lecturer",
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
    setFullName("");
    setError("");
    setRegistrationMessage("");
  }

  function changeIntent(nextIntent: AuthIntent) {
    setIntent(nextIntent);
    setError("");
    setRegistrationMessage("");
    setPassword("");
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
          <p className="eyebrow">
            {intent === "register" ? "Join GOU Attendance" : "Welcome back"}
          </p>
          <h2>
            {intent === "register"
              ? "Request an account"
              : "Sign in to continue"}
          </h2>
          <p className="form-intro">
            {intent === "register"
              ? "Use the details held by your department. A coordinator will review your request."
              : "Choose your account type to get started."}
          </p>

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
              {intent === "register" ? "Lecturer" : "Staff"}
            </button>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            {intent === "register" && (
              <>
                <label htmlFor="full-name">Full name</label>
                <div className="input-wrap">
                  <UserCircle size={19} aria-hidden="true" />
                  <input
                    autoComplete="name"
                    id="full-name"
                    name="fullName"
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Enter your name as it appears in university records"
                    required
                    type="text"
                    value={fullName}
                  />
                </div>
              </>
            )}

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
                autoComplete={
                  intent === "register" ? "new-password" : "current-password"
                }
                id="password"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                minLength={intent === "register" ? 12 : undefined}
                placeholder={
                  intent === "register"
                    ? "Use at least 12 characters"
                    : "Enter your password"
                }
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

            {registrationMessage && (
              <p className="inline-message success-message" role="status">
                {registrationMessage}
              </p>
            )}

            <button
              className="button button-primary sign-in-button"
              disabled={submitting}
              type="submit"
            >
              {submitting
                ? intent === "register"
                  ? "Submitting..."
                  : "Signing in..."
                : intent === "register"
                  ? "Request account"
                  : "Sign in"}
              {!submitting && <ArrowRight size={19} weight="bold" />}
            </button>
          </form>

          <p className="login-help auth-mode-toggle">
            {intent === "register" ? (
              <>
                Already have an account?{" "}
                <button onClick={() => changeIntent("sign-in")} type="button">
                  Sign in
                </button>
              </>
            ) : (
              <>
                Need an account?{" "}
                <button onClick={() => changeIntent("register")} type="button">
                  Request one
                </button>
              </>
            )}
          </p>
          <p className="login-help">
            {intent === "register"
              ? "Registration stays pending until the coordinator checks your details."
              : "Need help signing in? Contact your department coordinator."}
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

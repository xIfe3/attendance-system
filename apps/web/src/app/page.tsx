"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./providers";
import { UniversityBrand } from "./university-brand";

export default function Home() {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!ready) {
      return;
    }
    router.replace(
      user
        ? user.role === "student"
          ? "/student"
          : user.role === "admin"
            ? "/admin"
            : "/lecturer"
        : "/login",
    );
  }, [ready, user, router]);

  return (
    <main className="page-loading" aria-label="Loading GOU Attendance">
      <UniversityBrand className="loading-brand" />
      <p>Loading GOU Attendance</p>
    </main>
  );
}

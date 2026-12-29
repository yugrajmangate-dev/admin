"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { useAdminStore } from "@/lib/admin-store";
import { getOrCreateRole } from "@/lib/user-profile";

export function AdminAuthGuard({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const { role, setRole, setUser, clearUser } = useAdminStore();

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        clearUser();
        router.push("/admin/login");
        setLoading(false);
        return;
      }

      // Set basic user info
      setUser(currentUser.uid, currentUser.email || "");

      try {
        setRole(db ? await getOrCreateRole(currentUser) : null);
      } catch (error) {
        console.error("Could not load the user profile:", error);
        setFailed(true);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, [router, setRole, setUser, clearUser]);

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-gray-200 border-t-[#FF4F5A]" />
          <p className="text-sm text-slate-400 font-medium">Verifying access...</p>
        </div>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
        <p className="text-sm text-slate-500">Could not check your access. Please reload the page.</p>
      </div>
    );
  }

  if (!role) return null;

  return <>{children}</>;
}

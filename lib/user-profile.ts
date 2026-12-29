import type { User } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";

import type { UserRole } from "@/lib/admin-store";
import { db } from "@/lib/firebase";

/**
 * Return the user's role, creating a vendor profile on the first sign-in.
 * An existing profile is never changed here. The "super_admin" role is set by
 * hand in the Firebase Console; the database rules refuse it from the app.
 */
export async function getOrCreateRole(user: User): Promise<UserRole> {
  const ref = doc(db, "users", user.uid);
  const snapshot = await getDoc(ref);
  if (snapshot.exists()) {
    return snapshot.data().role === "super_admin" ? "super_admin" : "vendor";
  }

  await setDoc(ref, {
    uid: user.uid,
    email: user.email,
    role: "vendor",
    createdAt: new Date().toISOString(),
  });
  return "vendor";
}

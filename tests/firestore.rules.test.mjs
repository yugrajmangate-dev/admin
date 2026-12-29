// Runs against the local Firestore emulator: npm run test:rules
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  addDoc, collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs,
  orderBy, query, setDoc, updateDoc, where,
} from "firebase/firestore";

let env;
const as = (uid, email = `${uid}@example.com`) =>
  env.authenticatedContext(uid, { email }).firestore();
const visitor = () => env.unauthenticatedContext().firestore();

const profile = (uid, role = "vendor") => ({
  uid, email: `${uid}@example.com`, role, createdAt: "2026-01-01",
});
const listing = (ownerId) => ({
  name: "Cafe", cuisine: "Indian", ownerId, rating: 4.5, suspended: false,
});
const booking = (userId) => ({ userId, restaurantId: "r1", createdAt: "2026-01-01" });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-dineup",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users/boss"), profile("boss", "super_admin"));
    await setDoc(doc(db, "users/asha"), profile("asha"));
    await setDoc(doc(db, "restaurants/r1"), listing("asha"));
    await setDoc(doc(db, "bookings/b1"), booking("guest"));
  });
});

test("guests see only their own bookings", async () => {
  const own = (db, uid) =>
    getDocs(query(collection(db, "bookings"), where("userId", "==", uid), orderBy("createdAt", "desc")));
  await assertSucceeds(own(as("guest"), "guest"));
  await assertFails(own(as("asha"), "guest"));
  await assertFails(getDocs(collection(as("asha"), "bookings")));
  await assertFails(getDoc(doc(as("asha"), "bookings/b1")));
  await assertFails(getDoc(doc(visitor(), "bookings/b1")));
  await assertSucceeds(getDocs(collection(as("boss"), "bookings")));
});

test("guests create and change bookings only for themselves", async () => {
  await assertSucceeds(addDoc(collection(as("guest"), "bookings"), booking("guest")));
  await assertFails(addDoc(collection(as("asha"), "bookings"), booking("guest")));
  await assertSucceeds(updateDoc(doc(as("guest"), "bookings/b1"), { status: "cancelled" }));
  await assertFails(updateDoc(doc(as("guest"), "bookings/b1"), { userId: "asha" }));
  await assertFails(deleteDoc(doc(as("asha"), "bookings/b1")));
  await assertSucceeds(deleteDoc(doc(as("guest"), "bookings/b1")));
});

test("nobody can make themselves super admin", async () => {
  await assertFails(updateDoc(doc(as("asha"), "users/asha"), { role: "super_admin" }));
  await assertFails(setDoc(doc(as("new"), "users/new"), profile("new", "super_admin")));
  // The old rules trusted this address, and anyone could sign up with it.
  const main = as("stranger", "main@admin.com");
  await assertFails(getDocs(collection(main, "users")));
  await assertFails(deleteDoc(doc(main, "restaurants/r1")));
});

test("a new vendor can create a profile and a listing", async () => {
  await assertSucceeds(setDoc(doc(as("new"), "users/new"), profile("new")));
  await assertFails(setDoc(doc(as("new"), "users/other"), profile("other")));
  await assertFails(setDoc(doc(as("new2"), "users/new2"), { ...profile("new2"), email: "a@b.c" }));
  await assertSucceeds(addDoc(collection(as("new"), "restaurants"), listing("new")));
  await assertFails(addDoc(collection(as("new"), "restaurants"), listing("asha")));
  await assertFails(addDoc(collection(as("new"), "restaurants"), { ...listing("new"), rating: 5 }));
  await assertFails(addDoc(collection(visitor(), "restaurants"), listing(null)));
});

test("owners edit their listing but not its rating, owner or suspension", async () => {
  const ref = doc(as("asha"), "restaurants/r1");
  await assertSucceeds(updateDoc(ref, { name: "New name", tour: { nodes: [] } }));
  await assertFails(updateDoc(ref, { rating: 5 }));
  await assertFails(updateDoc(ref, { suspended: true }));
  await assertFails(updateDoc(ref, { ownerId: "guest" }));
  await assertFails(updateDoc(doc(as("guest"), "restaurants/r1"), { name: "Mine" }));
  await assertFails(deleteDoc(doc(as("guest"), "restaurants/r1")));
  await assertSucceeds(deleteDoc(ref));
});

test("a super admin can manage everything", async () => {
  const db = as("boss");
  await assertSucceeds(getCountFromServer(query(collection(db, "users"), where("role", "==", "vendor"))));
  await assertSucceeds(updateDoc(doc(db, "restaurants/r1"), { suspended: true }));
  await assertSucceeds(addDoc(collection(db, "restaurants"), listing(null)));
  await assertSucceeds(deleteDoc(doc(db, "restaurants/r1")));
});

test("visitors can read restaurants", async () => {
  await assertSucceeds(getDocs(collection(visitor(), "restaurants")));
});

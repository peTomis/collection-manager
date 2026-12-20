// Server only: a user's account as a whole, to download it or delete it (the rights described on /privacy)
import { ObjectId } from "mongodb";
import { getDb, inTransaction } from "@/lib/mongodb";
import { fetchBindersWithCard } from "@/lib/db/binders";
import { fetchWishlistsWithCard } from "@/lib/db/wishlists";
import { fetchPortfolio } from "@/lib/db/portfolios";

// Everything stored about the user: the profile saved at sign in, the collection and the portfolio history
export const exportAccount = async (user: ObjectId) => {
  const db = await getDb();
  const [profile, binders, wishlists, portfolio] = await Promise.all([
    db.collection("users").findOne({ _id: user }, { projection: { _id: 0, provider: 1, email: 1, name: 1, image: 1, createdAt: 1, lastLoginAt: 1 } }),
    fetchBindersWithCard(user),
    fetchWishlistsWithCard(user),
    fetchPortfolio(user),
  ]);
  return { exportedAt: new Date().toISOString(), profile, binders, wishlists, portfolio };
};

// Every document of the user, in one transaction: a failure leaves the account whole, never half deleted.
// The scraper only updates existing portfolios, so it doesn't bring this one back.
export const deleteAccount = async (user: ObjectId): Promise<boolean> => {
  const deleted = await inTransaction(async (db, session) => {
    for (const name of ["binder-items", "wishlist-items", "binders", "wishlists", "portfolios"]) {
      await db.collection(name).deleteMany({ user }, { session });
    }
    const { deletedCount } = await db.collection("users").deleteOne({ _id: user }, { session });
    return deletedCount === 1;
  });
  seen.delete(String(user));
  return deleted;
};

// Accounts found in the last minute on this server instance, until when: reads may trust them without a lookup
const seen = new Map<string, number>();
const SEEN_MS = 60 * 1000;
const SEEN_MAX = 10_000;

// Whether the account still exists: a session outlives its deleted account (JWTs are stateless) until it expires.
// recent: an account found in the last minute counts, for reads only. A read on another instance in the minute after a deletion
// finds the collection already gone; a write always looks, so it never recreates a collection nobody owns.
export const accountExists = async (user: ObjectId, recent = false): Promise<boolean> => {
  const key = String(user);
  if (recent && (seen.get(key) ?? 0) > Date.now()) return true;
  const exists = !!(await (await getDb()).collection("users").findOne({ _id: user }, { projection: { _id: 1 } }));
  if (!exists) seen.delete(key);
  else {
    if (seen.size >= SEEN_MAX) seen.clear();
    seen.set(key, Date.now() + SEEN_MS);
  }
  return exists;
};

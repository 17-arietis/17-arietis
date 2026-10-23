import { redirect } from "next/navigation";
import { getCurrentUser } from "../lib/session.js";
import GateClient from "../components/auth/GateClient.jsx";
import { production } from "../../server/db.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function Home({ searchParams }) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (user && user.role !== "guest" && params.sky !== "1") redirect("/station");
  return (
    <GateClient
      user={user}
      development={!production}
      initialLogin={params.login === "1"}
    />
  );
}

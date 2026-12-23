import type { ClientConfig } from "pg";
import { SUPABASE_CA } from "./supabase-ca";

/** Supabase signs its own certificates, so its connections are checked against its root certificate. */
export function connection(address: string): ClientConfig {
  const url = new URL(address);
  if (!url.hostname.endsWith(".supabase.com")) return { connectionString: address };
  url.searchParams.delete("sslmode");
  return { connectionString: url.href, ssl: { ca: SUPABASE_CA } };
}

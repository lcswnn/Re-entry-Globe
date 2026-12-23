import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { connection } from "./connection";
import { SUPABASE_CA } from "./supabase-ca";

test("Supabase is checked against its own certificate", () => {
  expect(connection("postgresql://web.abc:pw@aws-1-us-east-2.pooler.supabase.com:6543/postgres?sslmode=require")).toEqual({
    connectionString: "postgresql://web.abc:pw@aws-1-us-east-2.pooler.supabase.com:6543/postgres", // sslmode would override ssl
    ssl: { ca: SUPABASE_CA },
  });
});

test("any other database is left as given", () => {
  const url = "postgresql://postgres@127.0.0.1:54329/web_test?sslmode=disable";
  expect(connection(url)).toEqual({ connectionString: url });
  expect(connection("postgresql://a:b@supabase.com.example.org/x")).not.toHaveProperty("ssl");
});

test("the certificate is the same one the predictor uses", () => {
  expect(SUPABASE_CA.trim()).toBe(readFileSync(new URL("../../db/supabase-ca.crt", import.meta.url), "utf8").replaceAll("\r", "").trim());
});

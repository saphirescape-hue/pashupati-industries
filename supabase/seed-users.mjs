import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

export const DEMO_USERS = [
  { email: "owner@pashupati.local", fullName: "Amit Agarwal", role: "owner" },
  { email: "aman@pashupati.local", fullName: "Aman Agarwal", role: "owner" },
  { email: "bina@pashupati.local", fullName: "Bina Agarwal", role: "management" },
  { email: "office@pashupati.local", fullName: "Office Staff", role: "office" },
  { email: "store@pashupati.local", fullName: "Storekeeper", role: "store" },
  { email: "floor@pashupati.local", fullName: "Shop Floor", role: "floor" },
];

export const DEMO_PASSWORD = "pashupati123";

function getConnectionConfig() {
  const envUrl = process.env.SUPABASE_URL;
  const envAnon = process.env.SUPABASE_ANON_KEY;
  const envService = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (envUrl && envService) {
    return {
      apiUrl: envUrl.replace(/\/$/, ""),
      anonKey: envAnon || "",
      serviceKey: envService,
      writeLocalEnv: false,
    };
  }

  const raw = execSync("supabase status -o json", { encoding: "utf8" });
  const status = JSON.parse(raw);
  return {
    apiUrl: status.API_URL,
    anonKey: status.ANON_KEY || status.PUBLISHABLE_KEY,
    serviceKey: status.SERVICE_ROLE_KEY || status.SECRET_KEY,
    writeLocalEnv: true,
  };
}

async function ensureDemoUsers() {
  const { apiUrl, anonKey, serviceKey, writeLocalEnv } = getConnectionConfig();

  if (!apiUrl || !serviceKey) {
    throw new Error("Missing Supabase URL or service key.");
  }

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  // List existing users
  const listRes = await fetch(`${apiUrl}/auth/v1/admin/users?per_page=100`, { headers });
  if (!listRes.ok) {
    throw new Error(`Failed to list users: ${listRes.status} ${await listRes.text()}`);
  }
  const { users: existing = [] } = await listRes.json();

  const userIds = new Map();
  for (const u of existing) {
    if (u.email) userIds.set(u.email.toLowerCase(), u.id);
  }

  for (const demo of DEMO_USERS) {
    let uid = userIds.get(demo.email);
    if (!uid) {
      const createRes = await fetch(`${apiUrl}/auth/v1/admin/users`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: demo.email,
          password: DEMO_PASSWORD,
          email_confirm: true,
          user_metadata: { full_name: demo.fullName },
        }),
      });
      if (!createRes.ok) {
        throw new Error(`Failed creating ${demo.email}: ${await createRes.text()}`);
      }
      const created = await createRes.json();
      uid = created.id;
      console.log(`Created user ${demo.email} (${demo.role})`);
    } else {
      console.log(`User ${demo.email} already exists (${uid})`);
    }

    // Ensure profile name and role match demo role
    const patchRes = await fetch(
      `${apiUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          email: demo.email,
          full_name: demo.fullName,
          role: demo.role,
        }),
      }
    );
    if (!patchRes.ok) {
      throw new Error(`Failed updating profile ${demo.email}: ${await patchRes.text()}`);
    }
  }

  if (writeLocalEnv && anonKey) {
    const envPath = resolve(process.cwd(), "web/.env.local");
    const envBody = [
      `NEXT_PUBLIC_SUPABASE_URL=${apiUrl}`,
      `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}`,
      "",
    ].join("\n");
    writeFileSync(envPath, envBody, "utf8");
    console.log(`Updated ${envPath}`);
  }
}

ensureDemoUsers().catch((err) => {
  console.error(err);
  process.exit(1);
});

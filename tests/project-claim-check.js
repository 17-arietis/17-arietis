process.env.DATABASE_URL = process.argv[2];
process.env.TURSO_AUTH_TOKEN = "";
delete process.env.VERCEL;
const { joinProject } = await import("../src/server/services/tasks.js");
const { closeDatabase } = await import("../src/server/db/client.js");
try {
  await joinProject(
    { id: process.argv[4], role: "member" },
    Number(process.argv[3]),
    {
      stage: "translation",
      startMs: Number(process.argv[5] || 0),
      endMs: Number(process.argv[6] || 100),
    },
  );
  console.log("ok");
} catch (error) {
  if (error.status !== 409) throw error;
  console.error(error.cause?.message || error.message);
  console.log("conflict");
} finally {
  await closeDatabase();
}

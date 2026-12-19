const test = require("node:test");
const assert = require("node:assert/strict");
const { adminSaveGameConfig } = require("../index");

test("admin writes reject unauthenticated callers", async () => {
  await assert.rejects(
    adminSaveGameConfig.run({ auth: null, data: {} }),
    (error) => error.code === "unauthenticated"
  );
});

test("admin writes reject other accounts and unverified admin emails", async () => {
  for (const [email, email_verified] of [
    ["player@example.com", true],
    ["rlsrevilo@gmail.com", false]
  ]) {
    await assert.rejects(
      adminSaveGameConfig.run({
        auth: { uid: "test-user", token: { email, email_verified } },
        data: {}
      }),
      (error) => error.code === "permission-denied"
    );
  }
});

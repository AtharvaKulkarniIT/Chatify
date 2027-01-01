const test = require("node:test");
const assert = require("node:assert/strict");
const {
  hashPassword,
  isValidPassword,
  isValidUsername,
  verifyPassword,
} = require("./auth");

test("validates usernames and passwords", () => {
  assert.equal(isValidUsername("alice_1"), true);
  assert.equal(isValidUsername("Alice"), false);
  assert.equal(isValidUsername("a".repeat(25)), false);
  assert.equal(isValidPassword("correct-horse-1"), true);
  assert.equal(isValidPassword("short"), false);
});

test("hashes passwords and rejects incorrect or absent users", async () => {
  const password = "correct-horse-1";
  const credentials = await hashPassword(password);
  const user = { ...credentials };

  assert.notEqual(credentials.passwordHash, password);
  assert.equal(await verifyPassword(password, user), true);
  assert.equal(await verifyPassword("incorrect-password", user), false);
  assert.equal(await verifyPassword(password, null), false);
});

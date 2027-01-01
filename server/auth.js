const { randomBytes, scrypt, timingSafeEqual } = require("crypto");
const { promisify } = require("util");

const scryptAsync = promisify(scrypt);
const PASSWORD_BYTES = 64;
const DUMMY_SALT = "chatify-invalid-login-salt";
const DUMMY_HASH = Buffer.alloc(PASSWORD_BYTES);

function isValidUsername(username) {
  return (
    typeof username === "string" &&
    username.length >= 3 &&
    username.length <= 24 &&
    /^[a-z0-9_]+$/.test(username)
  );
}

function isValidPassword(password) {
  return (
    typeof password === "string" &&
    password.length >= 12 &&
    password.length <= 128
  );
}

async function hashPassword(password) {
  const passwordSalt = randomBytes(16).toString("hex");
  const passwordHash = await scryptAsync(password, passwordSalt, PASSWORD_BYTES);
  return { passwordHash: passwordHash.toString("hex"), passwordSalt };
}

async function verifyPassword(password, user) {
  const salt = user ? user.passwordSalt : DUMMY_SALT;
  const actualHash = await scryptAsync(password, salt, PASSWORD_BYTES);
  const expectedHash = user
    ? Buffer.from(user.passwordHash, "hex")
    : DUMMY_HASH;
  const matches =
    expectedHash.length === PASSWORD_BYTES &&
    timingSafeEqual(actualHash, expectedHash);
  return Boolean(user) && matches;
}

module.exports = { hashPassword, isValidPassword, isValidUsername, verifyPassword };

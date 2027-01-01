const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { io } = require("socket.io-client");
const forge = require("node-forge");
const mongoose = require("mongoose");
const { server, sessionStore, startServer } = require("./app");

const baseUrl = `http://127.0.0.1:${process.env.PORT || 3000}`;
const openSockets = [];
const password = "Very-Long-Smoke-2027!";
const suffix = Date.now().toString().slice(-8);

function waitForEvent(socket, eventName) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${eventName}.`)),
      10000,
    );
    socket.once(eventName, (...args) => {
      clearTimeout(timer);
      resolve(args);
    });
  });
}

async function register(username) {
  const response = await fetch(`${baseUrl}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(response.status, 201);
  return response.headers.get("set-cookie").split(";")[0];
}

function connectSocket(cookie) {
  return new Promise((resolve, reject) => {
    const socket = io(baseUrl, {
      transports: ["websocket"],
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    openSockets.push(socket);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("Timed out waiting for authenticated socket."));
    }, 10000);
    socket.once("connect_error", (error) => {
      clearTimeout(timer);
      socket.close();
      reject(error);
    });
    socket.once("server-public-key", (pem) => {
      const aesKey = forge.random.getBytesSync(32);
      const publicKey = forge.pki.publicKeyFromPem(pem);
      socket.once("encryption-ready", () => {
        clearTimeout(timer);
        resolve({ socket, aesKey });
      });
      socket.emit(
        "client-aes-key",
        forge.util.encode64(publicKey.encrypt(aesKey, "RSA-OAEP")),
      );
    });
  });
}

before(async () => {
  const databaseName = new URL(process.env.MONGODB_URI).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("Integration tests require a database ending in _test.");
  }
  await startServer();
});

after(async () => {
  for (const socket of openSockets) socket.close();
  if (server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
  await sessionStore.close();
  await mongoose.disconnect();
});

test("sessions authenticate sockets and prevent sender spoofing", async () => {
  const usernameA = `smokea${suffix}`;
  const usernameB = `smokeb${suffix}`;
  const [cookieA, cookieB] = await Promise.all([
    register(usernameA),
    register(usernameB),
  ]);

  const duplicate = await fetch(`${baseUrl}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: usernameA, password }),
  });
  assert.equal(duplicate.status, 409);

  const unauthenticatedSocket = io(baseUrl, {
    transports: ["websocket"],
    reconnection: false,
  });
  openSockets.push(unauthenticatedSocket);
  const [authenticationError] = await waitForEvent(
    unauthenticatedSocket,
    "connect_error",
  );
  assert.match(authenticationError.message, /Authentication required/);

  const receiver = await connectSocket(cookieB);
  const sender = await connectSocket(cookieA);
  const receivedMessage = waitForEvent(receiver.socket, "chat");
  const iv = forge.random.getBytesSync(16);
  const cipher = forge.cipher.createCipher("AES-CBC", sender.aesKey);
  cipher.start({ iv });
  cipher.update(forge.util.createBuffer("authenticated message", "utf8"));
  cipher.finish();
  sender.socket.emit("chat", {
    sender: "someone_else",
    message: forge.util.encode64(cipher.output.getBytes()),
    iv: forge.util.encode64(iv),
  });

  const [message] = await receivedMessage;
  assert.equal(message.sender, usernameA);
  const decipher = forge.cipher.createDecipher("AES-CBC", receiver.aesKey);
  decipher.start({ iv: forge.util.decode64(message.iv) });
  decipher.update(
    forge.util.createBuffer(forge.util.decode64(message.message)),
  );
  assert.equal(decipher.finish(), true);
  assert.equal(decipher.output.toString(), "authenticated message");

  const senderDisconnected = waitForEvent(sender.socket, "disconnect");
  const logout = await fetch(`${baseUrl}/api/logout`, {
    method: "POST",
    headers: { Cookie: cookieA },
  });
  assert.equal(logout.status, 204);
  await senderDisconnected;
  const staleSession = await fetch(`${baseUrl}/api/me`, {
    headers: { Cookie: cookieA },
  });
  assert.equal(staleSession.status, 401);
});

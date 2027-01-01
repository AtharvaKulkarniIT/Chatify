require("dotenv").config();

const express = require("express");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const http = require("http");
const mongoose = require("mongoose");
const socketio = require("socket.io");
const forge = require("node-forge");
const { hashPassword, isValidPassword, isValidUsername, verifyPassword } = require("./auth");

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const MONGODB_URI = process.env.MONGODB_URI;
const SESSION_SECRET = process.env.SESSION_SECRET;
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI must be configured.");
}
if (!SESSION_SECRET || Buffer.byteLength(SESSION_SECRET) < 32) {
  throw new Error("SESSION_SECRET must contain at least 32 bytes.");
}

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      minlength: 3,
      maxlength: 24,
      match: USERNAME_PATTERN,
    },
    passwordHash: { type: String, required: true },
    passwordSalt: { type: String, required: true },
  },
  { timestamps: true },
);

const User = mongoose.model("User", userSchema);
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));

const sessionStore = MongoStore.create({
  mongoUrl: MONGODB_URI,
  collectionName: "sessions",
  ttl: SESSION_MAX_AGE / 1000,
});

const sessionMiddleware = session({
  name: "chatify.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: sessionStore,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_MAX_AGE,
  },
});

app.use(sessionMiddleware);

function saveAuthenticatedSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }
      req.session.user = {
        id: user._id.toString(),
        username: user.username,
      };
      req.session.save((saveError) => {
        if (saveError) reject(saveError);
        else resolve();
      });
    });
  });
}

app.post("/api/register", async (req, res) => {
  const username =
    typeof req.body?.username === "string"
      ? req.body.username.trim().toLowerCase()
      : "";
  const { password } = req.body || {};

  if (!isValidUsername(username) || !isValidPassword(password)) {
    return res.status(400).json({
      error: "Use a 3–24 character username (letters, numbers, underscores) and a 12–128 character password.",
    });
  }

  const { passwordHash, passwordSalt } = await hashPassword(password);
  let user;
  try {
    user = await User.create({ username, passwordHash, passwordSalt });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "That username is already taken." });
    }
    throw error;
  }

  await saveAuthenticatedSession(req, user);
  return res.status(201).json({ username: user.username });
});

app.post("/api/login", async (req, res) => {
  const username =
    typeof req.body?.username === "string"
      ? req.body.username.trim().toLowerCase()
      : "";
  const { password } = req.body || {};

  if (!isValidUsername(username) || !isValidPassword(password)) {
    return res.status(401).json({ error: "Invalid username or password." });
  }

  const user = await User.findOne({ username });
  if (!(await verifyPassword(password, user))) {
    return res.status(401).json({ error: "Invalid username or password." });
  }

  await saveAuthenticatedSession(req, user);
  return res.json({ username: user.username });
});

app.get("/api/me", (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: "Authentication required." });
  }
  return res.json({ username: req.session.user.username });
});

app.post("/api/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) {
      next(error);
      return;
    }
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.sessionID === req.sessionID) socket.disconnect(true);
    }
    res.clearCookie("chatify.sid", {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    res.sendStatus(204);
  });
});

app.use((error, _req, res, _next) => {
  console.error("Request failed:", error);
  res.status(500).json({ error: "Internal server error." });
});

console.log("Generating RSA keys, please wait...");
const keypair = forge.pki.rsa.generateKeyPair({ bits: 2048 });
const serverPublicKeyPem = forge.pki.publicKeyToPem(keypair.publicKey);
const serverPrivateKey = keypair.privateKey;
console.log("RSA keys ready.");

const clientAesKeys = new Map();
const server = http.createServer(app);
const io = socketio(server);

io.engine.use(sessionMiddleware);
io.use((socket, next) => {
  const user = socket.request.session?.user;
  if (!user) {
    next(new Error("Authentication required."));
    return;
  }
  socket.data.username = user.username;
  socket.data.sessionID = socket.request.sessionID;
  next();
});

io.on("connection", (socket) => {
  socket.emit("server-public-key", serverPublicKeyPem);

  socket.on("client-aes-key", (encryptedAesKey) => {
    try {
      if (typeof encryptedAesKey !== "string") {
        throw new Error("Invalid encrypted AES key.");
      }
      const decryptedAesKey = serverPrivateKey.decrypt(
        forge.util.decode64(encryptedAesKey),
        "RSA-OAEP",
      );
      clientAesKeys.set(socket.id, decryptedAesKey);
      socket.emit("encryption-ready");
    } catch (error) {
      console.error("Failed to decrypt AES key:", error);
      socket.disconnect(true);
    }
  });

  socket.on("chat", (data) => {
    const senderAesKey = clientAesKeys.get(socket.id);
    if (
      !senderAesKey ||
      typeof data?.iv !== "string" ||
      typeof data?.message !== "string" ||
      data.message.length > 1_000_000
    ) {
      return;
    }

    try {
      const iv = forge.util.decode64(data.iv);
      const encrypted = forge.util.decode64(data.message);
      const decipher = forge.cipher.createDecipher("AES-CBC", senderAesKey);
      decipher.start({ iv });
      decipher.update(forge.util.createBuffer(encrypted));
      if (!decipher.finish()) {
        throw new Error("Message decryption failed.");
      }
      const plaintext = decipher.output.toString();

      for (const [socketId, aesKey] of clientAesKeys) {
        const newIv = forge.random.getBytesSync(16);
        const cipher = forge.cipher.createCipher("AES-CBC", aesKey);
        cipher.start({ iv: newIv });
        cipher.update(forge.util.createBuffer(plaintext, "utf8"));
        cipher.finish();

        io.to(socketId).emit("chat", {
          sender: socket.data.username,
          message: forge.util.encode64(cipher.output.getBytes()),
          iv: forge.util.encode64(newIv),
        });
      }
    } catch (error) {
      console.error("Failed to process chat message:", error);
    }
  });

  socket.on("disconnect", () => {
    clientAesKeys.delete(socket.id);
  });
});

async function startServer() {
  await mongoose.connect(MONGODB_URI);
  await User.init();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, HOST, resolve);
  });
  console.log(`Server listening on http://${HOST}:${PORT}`);
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Failed to start Chatify server:", error);
    process.exitCode = 1;
  });
}

module.exports = { app, server, sessionStore, startServer };

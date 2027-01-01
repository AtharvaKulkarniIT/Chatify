# Chatify

Chatify is a real-time chat application built with React, Node.js, and Socket.IO.

## Project structure

```text
frontend/   React chat client
server/     Socket.IO server and account API
```

## Run locally

Use Node.js 20.19 or newer and run MongoDB locally, or configure a MongoDB deployment. Copy `server/.env.example` to `server/.env`, set `SESSION_SECRET` to a fresh 32-byte-or-longer random value, and set `MONGODB_URI` to your database URI. Never commit `.env` or share production secrets.

Generate a session secret with:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

In separate terminals:

```sh
cd server
npm ci
npm start
```

```sh
cd frontend
npm ci
npm start
```

Open <http://localhost:3001> to register an account or log in. Usernames are 3–24 letters, numbers, or underscores; passwords must be 12–128 characters. Open a second browser profile or private window to sign in as another account. Sessions are stored in MongoDB; the server authenticates each socket and derives the displayed sender from the signed-in account, not a URL or message field. In production, serve the frontend and proxy `/api` and `/socket.io` to the Node server on the same origin, over HTTPS.

To validate the frontend:

```sh
cd frontend
npm test -- --watchAll=false
npm run build
```

The backend is syntax-checked, its password validation/hashing helpers are unit-tested, and CI runs registration, authenticated socket messaging, sender-spoofing, and logout checks against an isolated MongoDB service.

GitHub Actions runs frontend tests/builds and audits production dependencies, plus server tests and dependency audits, on every branch push and pull request. CodeQL scans JavaScript weekly and on every branch push and pull request. Dependabot checks npm dependencies and GitHub Actions weekly; patch and minor Dependabot pull requests targeting `main` are eligible for squash auto-merge after required checks pass.

For auto-merge, enable **Allow auto-merge** in repository settings and protect `main` by requiring the `CI / frontend` and `CI / server` checks. Without those required checks, GitHub can merge an auto-merge-enabled pull request before CI has completed.

Automatic Copilot pull-request reviews must be enabled in Copilot code review settings and require an eligible Copilot plan. They cannot be activated by a repository workflow on the free plan. See [GitHub's Copilot review setup](https://docs.github.com/en/copilot/how-tos/copilot-on-github/set-up-copilot/configure-code-review).

Create React App 5 is deprecated. Its remaining dependency advisories are in the development/build toolchain; production dependencies and the server audit cleanly. Clearing the build-tool advisories requires migrating from Create React App rather than forcing incompatible dependency overrides.

## Encryption notice

The app encrypts messages between clients and the server using an RSA/AES handshake, but the server decrypts each message before re-encrypting it for recipients. This is **not end-to-end encryption**: the server can read message contents. The handshake also does not authenticate the server. Do not use this implementation to protect sensitive messages; production deployments also need HTTPS/WSS.

## License

MIT. See [LICENSE](LICENSE).

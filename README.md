# New Year Family Colour Roulette 🎡

A small, mobile-friendly family game with a Node/Express backend and JSON-file persistence. No database and no AI API are used.

## Requirements
- Node.js 20 or newer
- npm

## Run locally
1. Open this folder in VS Code.
2. In the terminal, run:

   ```bash
   npm install
   cp .env.example .env
   ```

3. Edit `.env` and set:
   - `ADMIN_PASSWORD` to your private admin password.
   - `SESSION_SECRET` to a long random secret (at least 32 characters).
4. Start the server:

   ```bash
   npm start
   ```

5. Open http://localhost:3000
6. Admin page: http://localhost:3000/?admin=1

Do not commit `.env` or the `data/` folder. Both are ignored by Git.

## How allocation works
At the start and after every reset, the server creates four slots for each colour. Lahari and Santosh are first placed together into a randomly chosen RED or BLUE team. The remaining ten names are shuffled with Node's cryptographic random generator and assigned to the remaining slots. This guarantees four members per colour, keeps Lahari out of GREEN, and keeps Lahari and Santosh together. Aryan, Nani and Sharanya are a separate fixed YELLOW kids team; they do not spin and are shown only in the admin team dashboard plus a public reminder. The assignment is revealed only when that person spins.

The server writes the assignment state to `data/state.json` using an atomic temporary-file rename. A restart on the same persistent disk restores the state.

## Deployment on Render
Create a **Web Service** from this GitHub repository:
- Build command: `npm install`
- Start command: `npm start`
- Runtime: Node
- Add environment variables `ADMIN_PASSWORD` and `SESSION_SECRET`.
- Add a persistent disk mounted at `/opt/render/project/src/data` (or set `DATA_FILE` to a file inside your chosen persistent mount).
- Set `DATA_FILE=/opt/render/project/src/data/state.json`.
- Use one running instance/one web service instance. The in-memory session store and JSON file are designed for a single server instance, not multiple replicas.

The admin password is not stored in frontend files. Use Render environment variables for deployment.

## Important limitations
- This is intentionally database-free. The JSON file is the persistent source of truth; the server loads it into memory at startup and writes changes to disk.
- A persistent disk is required on hosting for assignments to survive deploys/restarts.
- Use one server instance. Multiple instances would each have separate in-memory state and sessions.
- A name is not identity verification: anyone who knows a participant's name could select it first. For a casual family game, share the link privately and ask everyone to select only their own name.
- Admin sessions are held in server memory and expire after 8 hours; a server restart signs the admin out.
- Do not share your admin password with participants.

## Test checklist
- 12 names appear in alphabetical order.
- 4 hidden slots per colour; Lahari is RED or BLUE.
- A successful spin is saved before its result is returned.
- Repeat spins return the original result and cannot change it.
- Admin routes require an authenticated session.
- Reset generates a new allocation and clears all revealed results.

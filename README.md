# BrainO HackVerse

National & Campus Hackathon Management Platform split into standalone `frontend/` (React + Vite + TypeScript) and `backend/` (Node.js + Express + MySQL) applications.

## Project Structure

- `frontend/` — Vite, React, TypeScript, Tailwind CSS, shadcn-ui
- `backend/` — Node.js, Express.js, MySQL (`mysql2`), JWT auth, Multer file uploads

## Prerequisites

- Node.js 18+
- MySQL Server 8.0+

## Backend Setup

1. Navigate to `backend/`:
   ```sh
   cd backend
   npm install
   ```
2. Configure `backend/.env` (pre-configured for local MySQL):
   ```env
   PORT=3000
   JWT_SECRET=development_secret_key_change_in_prod
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=MySQL@2026New
   DB_NAME=brainohack_db
   ```
3. Start the backend server (automatically creates `brainohack_db`, initializes tables from `schema.sql`, and seeds the default admin account):
   ```sh
   npm start
   ```

## Frontend Setup

1. Navigate to `frontend/`:
   ```sh
   cd frontend
   npm install
   ```
2. Start the development server:
   ```sh
   npm run dev
   ```
   The frontend runs at `http://localhost:8080` and proxies `/api` and `/uploads` to `http://localhost:3000`.

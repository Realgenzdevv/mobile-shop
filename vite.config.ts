import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// Requests to /api are passed to the backend. Change the port here if you change PORT in backend/.env.
export default defineConfig({ plugins: [react()], server: { proxy: { "/api": "http://localhost:4000" } } });

import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

const api = axios.create({
  baseURL: API,
  withCredentials: true,
});

// Attach bearer token if present (fallback for cookies blocked)
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("volvo_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const tenantOverride = localStorage.getItem("volvo_tenant_override");
  if (tenantOverride) config.headers["X-Tenant-Id"] = tenantOverride;
  return config;
});

export function formatApiError(err) {
  const detail = err?.response?.data?.detail;
  if (!detail) return err.message || "Something went wrong";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((e) => e?.msg || JSON.stringify(e)).join(", ");
  return String(detail);
}

export default api;

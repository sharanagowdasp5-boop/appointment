import axios from "axios";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const client = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 20000,
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem("medibook-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export async function api(path, options = {}) {
  const { method = "GET", body, headers, ...config } = options;
  try {
    const response = await client.request({
      ...config,
      url: path,
      method,
      data: typeof body === "string" ? JSON.parse(body) : body,
      headers,
    });
    return response.data;
  } catch (error) {
    const message = error.response?.data?.message
      || (error.request ? "The API is unavailable. Check your connection and try again." : "We couldn't complete your request. Please try again.");
    throw new Error(message);
  }
}

export function formatDate(date) {
  return new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date));
}

export function hospitalDate(daysFromToday = 0, timeZone = "Asia/Kolkata") {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const date = new Date(`${today}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
}

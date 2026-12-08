import axios from "axios";

const API_URL = (import.meta.env.VITE_API_URL || "https://appointment-d75d.onrender.com").trim().replace(/\/$/, "");
export const API_ORIGIN = API_URL;
const client = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 20000,
});
let sessionExpiryNotified = false;

client.interceptors.request.use((config) => {
  const token = localStorage.getItem("medibook-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use((response) => {
  if ((response.config.url || "").endsWith("/auth/login")) sessionExpiryNotified = false;
  return response;
}, (error) => {
  const requestUrl = error.config?.url || "";
  const requestPath = requestUrl.split("?")[0];
  const authorization = error.config?.headers?.Authorization || error.config?.headers?.authorization;
  const isAuthRequest = requestPath.endsWith("/auth/login") || requestPath.endsWith("/auth/register");
  if (error.response?.status === 401 && authorization && !isAuthRequest && !sessionExpiryNotified) {
    sessionExpiryNotified = true;
    window.dispatchEvent(new Event("medibook:session-expired"));
  }
  return Promise.reject(error);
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
    const requestError = new Error(message);
    requestError.details = error.response?.data?.details;
    throw requestError;
  }
}

export async function downloadFile(path, filename) {
  try {
    const response = await client.get(path, { responseType: "blob" });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    const responseData = error.response?.data;
    const responseMessage = responseData instanceof Blob
      ? JSON.parse(await responseData.text()).message
      : responseData?.message;
    throw new Error(responseMessage || (error.request ? "The API is unavailable. Check your connection and try again." : "We couldn't complete your request. Please try again."));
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

import axios from "axios";

const API_URL = (import.meta.env.VITE_API_URL || "")
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");
export const API_ORIGIN = API_URL;
const client = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 20000,
});
let sessionExpiryNotified = false;

function shouldRetry(error) {
  const method = error.config?.method?.toUpperCase();
  const retryCount = error.config?.__retryCount || 0;
  const noResponse = Boolean(error.request) && !error.response;
  const transientResponse = [502, 503, 504].includes(error.response?.status);
  return ["GET", "HEAD"].includes(method)
    && retryCount < 1
    && (noResponse || transientResponse);
}

function requestEndpoint(error) {
  const uri = client.getUri(error.config || {});
  return uri.split("?")[0];
}

function makeRequestError(error, responseMessage) {
  const method = error.config?.method?.toUpperCase() || "GET";
  const endpoint = requestEndpoint(error);
  const status = error.response?.status;
  const code = error.code;
  let message;

  if (status) {
    message = `${method} ${endpoint} returned HTTP ${status}${responseMessage ? `: ${responseMessage}` : ""}`;
  } else if (error.request) {
    const reason = error.message || "No response received";
    message = `${method} ${endpoint} received no HTTP response${code ? ` (${code})` : ""}: ${reason}. Check API availability and CORS for this frontend origin.`;
  } else {
    message = `${method} ${endpoint} could not be sent: ${error.message || "Request setup failed."}`;
  }

  const requestError = new Error(message, { cause: error });
  requestError.status = status;
  requestError.endpoint = endpoint;
  requestError.method = method;
  requestError.code = code;
  requestError.details = error.response?.data?.details;
  requestError.retryable = !status || [502, 503, 504].includes(status);
  return requestError;
}

client.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem("medibook-token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } catch {
    // Ignore storage access restrictions in embedded previews
  }
  return config;
});

client.interceptors.response.use((response) => {
  if ((response.config.url || "").endsWith("/auth/login") || (response.config.url || "").endsWith("/auth/admin-setup")) sessionExpiryNotified = false;
  return response;
}, (error) => {
  if (shouldRetry(error)) {
    error.config.__retryCount = (error.config.__retryCount || 0) + 1;
    return new Promise((resolve) => setTimeout(resolve, 300))
      .then(() => client.request(error.config));
  }
  const requestUrl = error.config?.url || "";
  const requestPath = requestUrl.split("?")[0];
  const authorization = error.config?.headers?.Authorization || error.config?.headers?.authorization;
  const isAuthRequest = requestPath.endsWith("/auth/login")
    || requestPath.endsWith("/auth/register")
    || requestPath.endsWith("/auth/admin-setup");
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
    throw makeRequestError(error, error.response?.data?.message);
  }
}

async function getBlobErrorMessage(error) {
  const responseData = error.response?.data;
  if (responseData instanceof Blob) {
    try {
      return JSON.parse(await responseData.text()).message;
    } catch {
      return undefined;
    }
  }
  return responseData?.message;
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
    throw makeRequestError(error, await getBlobErrorMessage(error));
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

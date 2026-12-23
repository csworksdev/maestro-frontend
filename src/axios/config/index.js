import { getSubdomain } from "@/redux/slicers/subdomainSlice";
import axios from "axios";
import { AUTH_COOKIE_KEYS, getCookie } from "@/utils/authCookies";
import {
  isLocalApiProxy,
  resolveAccessApiBaseUrl,
  resolveApiBaseUrl,
} from "@/utils/apiUrl";
import { logOut, setUser, useAuthStore } from "@/redux/slicers/authSlice";

const ABSOLUTE_URL_REGEX = /^(https?:|data:|blob:)/i;
const NGROK_SKIP_BROWSER_WARNING_HEADER = "ngrok-skip-browser-warning";
const useLocalProxy = isLocalApiProxy();
const baseURL = resolveApiBaseUrl();
const accessMutationBaseURL = resolveAccessApiBaseUrl();

const getToken = () =>
  useAuthStore.getState().access || getCookie(AUTH_COOKIE_KEYS.access);

const getRefreshToken = () =>
  useAuthStore.getState().refresh || getCookie(AUTH_COOKIE_KEYS.refresh);

let pendingRefresh = null;

export const refreshAccessToken = async () => {
  const refresh = getRefreshToken();
  if (!refresh) {
    throw new Error("Missing refresh token");
  }

  if (pendingRefresh?.token === refresh) {
    return pendingRefresh.promise;
  }

  const promise = axios
    .post(`${baseURL}/auth/token/refresh/`, { refresh }, { timeout: 10000 })
    .then(({ data }) => {
      if (typeof data?.access !== "string" || !data.access) {
        throw new Error("Missing access token in refresh response");
      }
      if (getRefreshToken() !== refresh) {
        throw new Error("Session changed during token refresh");
      }
      const state = useAuthStore.getState();
      setUser({
        refresh: data.refresh || refresh,
        access: data.access,
        data: state.data,
        rememberMe: state.rememberMe,
      });
      return data.access;
    })
    .catch((error) => {
      const { status, data } = error.response || {};
      const tokenRejected =
        status === 401 &&
        (data?.code === "token_not_valid" || data?.code === "no_active_account");
      if (tokenRejected && getRefreshToken() === refresh) {
        logOut();
      }
      throw error;
    })
    .finally(() => {
      if (pendingRefresh?.promise === promise) {
        pendingRefresh = null;
      }
    });

  pendingRefresh = { token: refresh, promise };
  return promise;
};

const parseNumber = (value) => {
  if (value == null || String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const configuredIntervalMinutes = parseNumber(
  import.meta.env.VITE_TOKEN_REFRESH_INTERVAL_MINUTES,
);
const configuredIntervalMs = parseNumber(
  import.meta.env.VITE_TOKEN_REFRESH_INTERVAL_MS,
);

let autoRefreshIntervalMs = null;
if (configuredIntervalMinutes != null) {
  autoRefreshIntervalMs = configuredIntervalMinutes * 60 * 1000;
} else if (configuredIntervalMs != null) {
  autoRefreshIntervalMs = configuredIntervalMs;
}

const AUTO_REFRESH_INTERVAL_MS =
  autoRefreshIntervalMs && autoRefreshIntervalMs > 0
    ? autoRefreshIntervalMs
    : null;

const refreshBufferSeconds = parseNumber(
  import.meta.env.VITE_TOKEN_REFRESH_BUFFER_SECONDS,
);
const REFRESH_BUFFER_MS =
  (refreshBufferSeconds != null ? refreshBufferSeconds : 60) * 1000;

const MIN_REFRESH_DELAY_MS = 5000;
const REFRESH_RETRY_DELAY_MS = 30000;

const decodeJwtPayload = (token) => {
  try {
    const parts = token?.split(".") || [];
    if (parts.length < 2) {
      return null;
    }

    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padding = (4 - (base64.length % 4)) % 4;
    const padded = base64 + "=".repeat(padding);

    const decoded =
      typeof atob === "function"
        ? atob(padded)
        : typeof Buffer !== "undefined"
          ? Buffer.from(padded, "base64").toString("utf-8")
          : null;

    return decoded ? JSON.parse(decoded) : null;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("Unable to decode access token payload");
    }
    return null;
  }
};

const getAccessExpiryDelay = (accessToken) => {
  const payload = decodeJwtPayload(accessToken);
  if (!payload?.exp) {
    return null;
  }

  const expiryMs = Number(payload.exp) * 1000;
  if (!Number.isFinite(expiryMs)) {
    return null;
  }

  const msUntilExpiry = expiryMs - Date.now() - REFRESH_BUFFER_MS;
  if (msUntilExpiry <= 0) {
    return MIN_REFRESH_DELAY_MS;
  }

  return Math.max(msUntilExpiry, MIN_REFRESH_DELAY_MS);
};

let refreshTimerId = null;
let unsubscribeFromStore = null;

const clearRefreshTimer = () => {
  if (refreshTimerId) {
    clearTimeout(refreshTimerId);
    refreshTimerId = null;
  }
};

const computeNextRefreshDelay = () => {
  const delays = [];
  const accessToken = getToken();

  if (AUTO_REFRESH_INTERVAL_MS) {
    delays.push(AUTO_REFRESH_INTERVAL_MS);
  }

  const expiryDelay = accessToken ? getAccessExpiryDelay(accessToken) : null;
  if (expiryDelay != null) {
    delays.push(expiryDelay);
  }

  const validDelays = delays.filter(
    (delay) => Number.isFinite(delay) && delay > 0,
  );

  if (!validDelays.length) {
    return null;
  }

  return Math.max(Math.min(...validDelays), MIN_REFRESH_DELAY_MS);
};

const scheduleAutoRefresh = (retry = false) => {
  clearRefreshTimer();

  if (!getRefreshToken()) {
    return;
  }

  const nextDelay = retry ? REFRESH_RETRY_DELAY_MS : computeNextRefreshDelay();
  if (!nextDelay) {
    return;
  }

  refreshTimerId = setTimeout(async () => {
    try {
      await refreshAccessToken();
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error(
          "Automatic access token refresh failed",
          error.response?.status ?? 'unavailable',
        );
      }
      scheduleAutoRefresh(true);
      return;
    }
    scheduleAutoRefresh();
  }, nextDelay);
};

const ensureStoreSubscription = () => {
  if (unsubscribeFromStore) {
    return;
  }

  unsubscribeFromStore = useAuthStore.subscribe((nextState, previousState) => {
    if (
      nextState.access !== previousState.access ||
      nextState.refresh !== previousState.refresh
    ) {
      scheduleAutoRefresh();
    }
  });
};

export const initializeTokenRefreshScheduler = () => {
  if (typeof window === "undefined") {
    return;
  }

  ensureStoreSubscription();
  scheduleAutoRefresh();
};

export const axiosConfig = axios.create({
  baseURL,
  withCredentials: false, // penting: karena pakai JWT, bukan cookie
});

export const axiosAccessMutationConfig = axios.create({
  baseURL: accessMutationBaseURL,
  withCredentials: false,
});

const applyAuthInterceptors = (client) => {
  // Request interceptor → inject token
  client.interceptors.request.use(
    (config) => {
      if (
        useLocalProxy &&
        typeof config.url === "string" &&
        config.url &&
        !config.url.startsWith("/") &&
        !ABSOLUTE_URL_REGEX.test(config.url)
      ) {
        config.url = `/${config.url}`;
      }

      if (useLocalProxy) {
        config.headers = config.headers || {};
        config.headers[NGROK_SKIP_BROWSER_WARNING_HEADER] = "true";
      }

      const token = getToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
        const { data, accessLoaded } = useAuthStore.getState();
        if (getSubdomain() === "management") {
          // An unselected workspace must not fall back to all memberships.
          config.headers["X-Maestro-Role"] = String(accessLoaded && data?.role_id || 0);
        }
      }
      return config;
    },
    (error) => Promise.reject(error),
  );

  // refresh token
  client.interceptors.response.use(
    (response) => response,
    async (error) => {
      const originalRequest = error.config;

      if (
        error.response?.status === 401 &&
        originalRequest &&
        !originalRequest._retry &&
        !originalRequest.skipAuthRefresh &&
        !originalRequest.signal?.aborted &&
        getRefreshToken()
      ) {
        originalRequest._retry = true;
        await refreshAccessToken();
        if (originalRequest.signal?.aborted) return Promise.reject(error);
        return client(originalRequest);
      }

      return Promise.reject(error);
    },
  );
};

applyAuthInterceptors(axiosConfig);
applyAuthInterceptors(axiosAccessMutationConfig);

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";

const auth = vi.hoisted(() => ({
  state: { access: "old-access", refresh: "refresh-token", data: {}, rememberMe: true },
  setUser: vi.fn(),
  logOut: vi.fn(),
}));
vi.mock("@/redux/slicers/authSlice", () => ({
  useAuthStore: { getState: () => auth.state, subscribe: () => () => {} },
  setUser: auth.setUser,
  logOut: auth.logOut,
}));
vi.mock("@/utils/fcm", () => ({ removeFcmToken: vi.fn() }));
vi.mock("@/utils/accessControl", () => ({ clearAccessCache: vi.fn() }));

describe("deployed API clients", () => {
  beforeEach(() => {
    vi.resetModules();
    auth.state = { access: "old-access", refresh: "refresh-token", data: {}, rememberMe: true };
    auth.setUser.mockReset();
    auth.logOut.mockReset();
    vi.stubEnv("DEV", false);
    vi.stubEnv("VITE_API_URL", "https://api.maestroswim.com");
    vi.stubEnv("VITE_ACCESS_API_URL", "https://api.maestroswim.com");
    vi.stubGlobal("window", { location: { hostname: "admin.dev.maestroswim.com" } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the selected management role per request without combining memberships", async () => {
    window.location.hostname = "management.localhost";
    const { axiosConfig } = await import("@/axios/config");
    const seen = [];
    axiosConfig.defaults.adapter = async (config) => {
      seen.push(config.headers.get("X-Maestro-Role"));
      return { status: 200, data: {}, config };
    };
    await axiosConfig.get("/api/pool/");
    auth.state.accessLoaded = true;
    for (const role_id of [7, 22]) {
      auth.state.data = { role_id, role_ids: [7, 22] };
      await axiosConfig.get("/api/pool/");
    }
    expect(seen).toEqual(["0", "7", "22"]);
  });

  it("sends login and access management to DEV without changing payload or auth headers", async () => {
    const { axiosConfig, axiosAccessMutationConfig } = await import("@/axios/config");
    const requests = [];
    const adapter = async (config) => {
      requests.push({ url: axios.getUri(config), data: config.data, headers: config.headers });
      return { status: 200, data: { access: "new-access" }, config };
    };
    axiosConfig.defaults.adapter = adapter;
    axiosAccessMutationConfig.defaults.adapter = adapter;
    const { login } = await import("@/axios/auth/auth");
    const credentials = { username: "test-user", password: "test-password" };
    await login(credentials);
    await axiosAccessMutationConfig.get("/auth/roles/");
    expect(requests.map(({ url }) => url)).toEqual([
      "https://api-dev.maestroswim.com/auth/users/login_v2/",
      "https://api-dev.maestroswim.com/auth/roles/",
    ]);
    expect(JSON.parse(requests[0].data)).toEqual(credentials);
    expect(requests[1].headers.Authorization).toBe("Bearer old-access");
    expect(requests[0].headers.has("ngrok-skip-browser-warning")).toBe(false);
  });

  it("refreshes on DEV and retries the original request with the new token", async () => {
    const { axiosConfig } = await import("@/axios/config");
    const refresh = vi.spyOn(axios, "post").mockResolvedValue({ data: { access: "new-access" } });
    const requests = [];
    axiosConfig.defaults.adapter = async (config) => {
      requests.push({ url: axios.getUri(config), token: config.headers.Authorization });
      if (!config._retry) {
        throw { config, response: { status: 401 } };
      }
      return { status: 200, data: { ok: true }, config };
    };
    // The real store updates synchronously when refresh succeeds.
    auth.setUser.mockImplementation((nextState) => { auth.state = nextState; });
    const result = await axiosConfig.get("/api/trainer/");
    expect(result.data).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledWith(
      "https://api-dev.maestroswim.com/auth/token/refresh/",
      { refresh: "refresh-token" },
      { timeout: 10000 },
    );
    expect(auth.state.refresh).toBe("refresh-token");
    expect(requests).toEqual([
      { url: "https://api-dev.maestroswim.com/api/trainer/", token: "Bearer old-access" },
      { url: "https://api-dev.maestroswim.com/api/trainer/", token: "Bearer new-access" },
    ]);
    expect(auth.logOut).not.toHaveBeenCalled();
  });

  it("uses the rotated refresh token for subsequent renewals", async () => {
    const { refreshAccessToken } = await import("@/axios/config");
    auth.setUser.mockImplementation((nextState) => { auth.state = nextState; });
    const refresh = vi.spyOn(axios, "post")
      .mockResolvedValueOnce({ data: { access: "new-access", refresh: "rotated-refresh" } })
      .mockResolvedValueOnce({ data: { access: "latest-access", refresh: "latest-refresh" } });

    await Promise.all([refreshAccessToken(), refreshAccessToken()]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(auth.state.refresh).toBe("rotated-refresh");

    await refreshAccessToken();
    expect(refresh.mock.calls[1][1]).toEqual({ refresh: "rotated-refresh" });
    expect(auth.state.refresh).toBe("latest-refresh");
  });

  it.each([
    ["a connection failure", new Error("Network Error")],
    ["a gateway outage", { response: { status: 503 } }],
    ["a rate limit", { response: { status: 429 } }],
    ["a generic proxy 401", { response: { status: 401 } }],
  ])("preserves the session when refresh hits %s", async (_description, failure) => {
    const { axiosConfig } = await import("@/axios/config");
    axiosConfig.defaults.adapter = async (config) => {
      throw { config, response: { status: 401 } };
    };
    vi.spyOn(axios, "post").mockRejectedValue(failure);

    await expect(axiosConfig.get("/api/trainer/")).rejects.toBe(failure);
    expect(auth.logOut).not.toHaveBeenCalled();
    expect(auth.setUser).not.toHaveBeenCalled();
  });

  it("ends the session when the API rejects the refresh token", async () => {
    const { refreshAccessToken } = await import("@/axios/config");
    const failure = { response: { status: 401, data: { code: "token_not_valid" } } };
    vi.spyOn(axios, "post").mockRejectedValue(failure);

    await expect(refreshAccessToken()).rejects.toBe(failure);
    expect(auth.logOut).toHaveBeenCalledTimes(1);
  });

  it("retries a scheduled refresh after a brief API outage", async () => {
    vi.useFakeTimers();
    vi.stubEnv("VITE_TOKEN_REFRESH_INTERVAL_MINUTES", "");
    vi.stubEnv("VITE_TOKEN_REFRESH_INTERVAL_MS", "10000");
    const { initializeTokenRefreshScheduler } = await import("@/axios/config");
    const refresh = vi.spyOn(axios, "post")
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockResolvedValueOnce({ data: { access: "new-access", refresh: "rotated-refresh" } });
    auth.setUser.mockImplementation((nextState) => { auth.state = nextState; });

    initializeTokenRefreshScheduler();
    await vi.advanceTimersByTimeAsync(10000);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(auth.logOut).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(29999);
    expect(refresh).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(auth.state.refresh).toBe("rotated-refresh");
  });

  it("does not restore an earlier session when its refresh finishes after logout", async () => {
    const { refreshAccessToken } = await import("@/axios/config");
    vi.spyOn(axios, "post").mockResolvedValue({
      data: { access: "new-access", refresh: "rotated-refresh" },
    });

    const pending = refreshAccessToken();
    auth.state = { access: "", refresh: "" };

    await expect(pending).rejects.toThrow("Session changed during token refresh");
    expect(auth.setUser).not.toHaveBeenCalled();
  });

  it("returns a login rejection without trying to renew the existing session", async () => {
    const { axiosConfig } = await import("@/axios/config");
    const { login } = await import("@/axios/auth/auth");
    const refresh = vi.spyOn(axios, "post");
    axiosConfig.defaults.adapter = async (config) => {
      throw { config, response: { status: 401 } };
    };
    await expect(login({ username: "test-user", password: "wrong-password" }))
      .rejects.toMatchObject({ response: { status: 401 } });
    expect(refresh).not.toHaveBeenCalled();
    expect(auth.logOut).not.toHaveBeenCalled();
  });

  it("preserves the production API URLs", async () => {
    vi.stubGlobal("window", { location: { hostname: "admin.maestroswim.com" } });
    const { axiosConfig, axiosAccessMutationConfig } = await import("@/axios/config");
    expect(axiosConfig.defaults.baseURL).toBe("https://api.maestroswim.com");
    expect(axiosAccessMutationConfig.defaults.baseURL).toBe("https://api.maestroswim.com");
  });
});

import { expect, it, vi } from "vitest";
import { useSubdomainStore } from "@/redux/slicers/subdomainSlice";
import { axiosConfig } from "../config";
import { AddCabang, DeleteCabang, EditCabang, getCabangAll } from "./cabang";

vi.mock("../config", () => ({
  axiosConfig: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

it.each(["management", "opx"])("routes Branch CRUD for %s", async (subdomain) => {
  useSubdomainStore.setState({ subdomain });
  const management = subdomain === "management";
  const url = management ? "/api/branch/v2/" : "/api/branch/";
  const data = { name: "Synthetic" };
  await getCabangAll({}, management);
  expect(axiosConfig.get).toHaveBeenLastCalledWith(url, { params: {} });
  await AddCabang(data);
  await EditCabang("1", data);
  await DeleteCabang("1");
  expect(axiosConfig.post).toHaveBeenLastCalledWith(url, data);
  expect(axiosConfig.put).toHaveBeenLastCalledWith(url + "1/", data);
  expect(axiosConfig.delete).toHaveBeenLastCalledWith(url + "1/");
  await getCabangAll({});
  expect(axiosConfig.get).toHaveBeenLastCalledWith("/api/branch/", { params: {} });
});

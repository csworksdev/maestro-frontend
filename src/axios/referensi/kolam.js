import { axiosConfig } from "../config";

export const getKolamAll = async (data) => {
  try {
    let response = await axiosConfig.get("/api/pool/", {
      params: data,
    });
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const getKolamByBranch = async (branch_id, data) => {
  try {
    let response = await axiosConfig.get(
      "/api/pool/branch/" + branch_id + "/",
      {
        params: data,
      }
    );
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const AddKolam = async (data) => {
  try {
    let response = await axiosConfig.post("/api/pool/", data);
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const EditKolam = async (id, data) => {
  return axiosConfig.put("/api/pool/" + id + "/", data);
};

export const UpdateKolamStatus = async (pool, isActive) => {
  const payload = {
    name: pool.name,
    address: pool.address ?? "",
    phone: pool.phone ?? "",
    branch: pool.branch,
    notes: pool.notes ?? "",
    entry_fee: Number(pool.entry_fee) || 0,
    pengantar_fee: Number(pool.pengantar_fee) || 0,
    is_active: isActive,
  };

  return axiosConfig.put("/api/pool/" + pool.pool_id + "/", payload);
};

export const DeleteKolam = async (id) => {
  try {
    let response = await axiosConfig.delete("/api/pool/" + id + "/");
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

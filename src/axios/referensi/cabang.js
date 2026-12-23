import { getSubdomain } from "@/redux/slicers/subdomainSlice";
import { axiosConfig } from "../config";

const branchPath = (management = getSubdomain() === "management") =>
  management ? "/api/branch/v2/" : "/api/branch/";

// Other features still use the legacy lookup for dropdown options.
export const getCabangAll = async (data, management = false) => {
  try {
    let response = await axiosConfig.get(branchPath(management), {
      params: data,
    });
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const AddCabang = async (data) => {
  try {
    let response = await axiosConfig.post(branchPath(), data);
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const EditCabang = async (id, data) => {
  try {
    let response = await axiosConfig.put(branchPath() + id + "/", data);
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const DeleteCabang = async (id) => {
  try {
    let response = await axiosConfig.delete(branchPath() + id + "/");
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

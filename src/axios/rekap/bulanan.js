import { axiosConfig } from "../config";

export const getRekapByTrainer = async (periode, trainer_id) => {
  try {
    let response = await axiosConfig.get(
      "api/order-report-trainer/" + periode + "/" + trainer_id + "/"
    );
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const ExportRekapBulanan = async (periode) => {
  try {
    const response = await axiosConfig.get("api/order-report/" + periode + "/", {
      responseType: "blob",
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "Rekap Order " + periode + ".xlsx");
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
    throw error;
  }
};

export const BayarPelatihByTrainer = async (order_detail_id) => {
  try {
    let response = await axiosConfig.put("api/pay-trainer/", {
      order_detail_ids: order_detail_id,
    });
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
    throw error;
  }
};

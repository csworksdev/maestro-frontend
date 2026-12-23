import { axiosConfig } from "../config";
import { getSubdomain } from "@/redux/slicers/subdomainSlice";
import { orderPrefix } from "@/utils/authRoles";
import { useAuthStore } from "@/redux/slicers/authSlice";

export const orderDomain = () => {
  const domain = getSubdomain();
  if (domain !== "management") return domain;
  const role = useAuthStore.getState().data?.roles;
  const prefix = orderPrefix(role);
  if (!prefix) throw new Error("Role ini tidak memiliki jalur API Order.");
  return prefix;
};

export const getOrderAll = async (data) => {
  try {
    let response = await axiosConfig.get(orderDomain() + "/order/", {
      params: data,
    });
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const getOrderById = async (id) => {
  try {
    let response = await axiosConfig.get(orderDomain() + "/order/" + id + "/");
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};
export const migrasiOrderById = async (orderId, key, value, meet) => {
  try {
    const body = { order_id: orderId, key, value };
    if (meet !== undefined && meet !== null) body.meet = meet;
    let response = await axiosConfig.put(
      orderDomain() + "/order/migrasi/",
      body,
    );
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
    throw error;
  }
};

export const getOrderExpired = async (data) => {
  try {
    let response = await axiosConfig.get(orderDomain() + "/order/expired/", {
      params: data,
    });
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const FindAvailableTrainer = async (data) => {
  try {
    let response = await axiosConfig.get(
      orderDomain() + "/orderfindtrainer/",
      {
        params: data,
      },
    );
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};
export const AddOrder = async (data) => {
  try {
    let response = await axiosConfig.post("/api/order/v2/", data);
    return response;
  } catch (error) {
    console.error("Error creating order:", error);
    throw error;
  }
};

export const EditOrder = async (id, data) => {
  try {
    let response = await axiosConfig.put(
      orderDomain() + "/order/" + id + "/",
      data,
    );
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

export const DeleteOrder = async (id) => {
  try {
    const response = await axiosConfig.delete(
      orderDomain() + "/order/" + id + "/",
    );
    return response;
  } catch (error) {
    console.error("Error deleting order:", error);
    return { status: "error", message: error.message };
  }
};

export const PerpanjangOrder = async (id, order_date) => {
  try {
    const response = await axiosConfig.post(
      orderDomain() + "/order/" + id + "/perpanjang/",
      {
        order_date: order_date,
      },
    );
    return response;
  } catch (error) {
    console.error("Error deleting order:", error);
    return { status: "error", message: error.message };
  }
};

export const getOrderFrequency = async (orderId) => {
  try {
    return await axiosConfig.get(
      orderDomain() + `/order/${orderId}/frequency/`,
    );
  } catch (error) {
    console.error("Error fetching order frequency:", error);
    throw error;
  }
};

export const updateOrderFrequency = async (orderId, data) => {
  try {
    return await axiosConfig.post(
      orderDomain() + `/order/${orderId}/frequency/`,
      data,
    );
  } catch (error) {
    console.error("Error updating order frequency:", error);
    throw error;
  }
};

export const SettleOrder = async (orderId) => {
  try {
    return await axiosConfig.post(
      orderDomain() + `/order/${orderId}/settled/`,
    );
  } catch (error) {
    console.error("Error settling order:", error);
    throw error;
  }
};

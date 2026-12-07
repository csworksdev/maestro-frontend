import { removeFcmToken } from "@/utils/fcm";
import { axiosConfig } from "../config";
import { clearAllCookies, getAuthCookies } from "@/utils/authCookies";
import { clearAccessCache } from "@/utils/accessControl";
import { clearScheduleCache } from "@/utils/scheduleCache";

// export const login = async (data) => {
//   try {
//     let response = await axiosConfig.post("/auth/users/login/", data, {
//       withCredentials: false,
//     });
//     return response;
//   } catch (error) {
//     console.error("Error fetching data:", error);
//   }
// };

export const login = (data) =>
  axiosConfig.post("/auth/users/login_v2/", data, {
    withCredentials: false,
    skipAuthRefresh: true,
  });

export const logout = async () => {
  try {
    const { refresh: refreshToken } = getAuthCookies();
    let response = await axiosConfig.post("/auth/users/logout/", {
      refresh: refreshToken,
    });
    if (response) {
      try {
        await removeFcmToken();
      } catch (tokenError) {
        console.error("Failed to remove FCM token during logout:", tokenError);
      }
      // Clear user data from local storage
      localStorage.removeItem("presenceSelected");
      localStorage.removeItem("persist:notification");
      localStorage.removeItem("persist:loading");
      localStorage.removeItem("persist:layout");
      localStorage.removeItem("persist:auth");
      localStorage.removeItem("menuItems");
      clearAccessCache();
      await clearScheduleCache();
      clearAllCookies();
    }
    return response;
  } catch (error) {
    console.error(
      "Logout request failed",
      error.response?.status ?? error.code ?? error.message,
    );
    await clearScheduleCache();
  }
};

export const register = async (data) => {
  try {
    let response = await axiosConfig.post("/auth/users/register/", data);
    return response;
  } catch (error) {
    console.error("Error fetching data:", error);
  }
};

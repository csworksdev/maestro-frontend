import { axiosConfig } from "@/axios/config";

const buildAutoFollowUpPath = (orderId, suffix = "") => {
  const order = encodeURIComponent(String(orderId));
  return `/admin/auto-followup/v2/${order}/${suffix}`;
};

export const claimAutoFollowUp = (orderId) =>
  axiosConfig.post(buildAutoFollowUpPath(orderId, "claim/"));

export const saveAutoFollowUpNote = (orderId, note) =>
  axiosConfig.patch(buildAutoFollowUpPath(orderId), { catatan: note });

export const recordAutoFollowUpAttempt = (
  orderId,
  note,
  attemptId = crypto.randomUUID(),
) => axiosConfig.post(
  buildAutoFollowUpPath(orderId, "attempts/"),
  { attempt_id: attemptId, catatan: note },
);

export const holdAutoFollowUp = (orderId) =>
  axiosConfig.post(buildAutoFollowUpPath(orderId, "hold/"));

export const completeAutoFollowUp = (orderId, isRenew) =>
  axiosConfig.post(buildAutoFollowUpPath(orderId, "complete/"), {
    is_renew: Boolean(isRenew),
  });

export const deleteAutoFollowUp = (orderId) =>
  axiosConfig.delete(buildAutoFollowUpPath(orderId));


export const getAutoFollowUpDashboard = (params, signal) =>
  axiosConfig.get("/admin/auto-followup/v2/dashboard/", { params, signal });

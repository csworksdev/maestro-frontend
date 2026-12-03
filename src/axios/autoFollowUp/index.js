import { axiosConfig } from "@/axios/config";

const buildAutoFollowUpPath = (orderId, studentId, suffix = "") => {
  const order = encodeURIComponent(String(orderId));
  const student = encodeURIComponent(String(studentId));
  return `/admin/auto-followup/v2/${order}/${student}/${suffix}`;
};

export const claimAutoFollowUp = (orderId, studentId) =>
  axiosConfig.post(buildAutoFollowUpPath(orderId, studentId, "claim/"));

export const recordAutoFollowUpAttempt = (
  orderId,
  studentId,
  attemptId = crypto.randomUUID(),
) => axiosConfig.post(
  buildAutoFollowUpPath(orderId, studentId, "attempts/"),
  { attempt_id: attemptId },
);

export const completeAutoFollowUp = (orderId, studentId, isRenew) =>
  axiosConfig.post(buildAutoFollowUpPath(orderId, studentId, "complete/"), {
    is_renew: Boolean(isRenew),
  });

export const deleteAutoFollowUp = (orderId, studentId) =>
  axiosConfig.delete(buildAutoFollowUpPath(orderId, studentId));


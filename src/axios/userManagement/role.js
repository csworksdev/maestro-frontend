import { axiosAccessMutationConfig as api } from "../config";

// The existing forms and user pickers use role_id/role_name; Django uses id/name.
export const getRolesAll = async (params) => {
  const response = await api.get("/auth/roles/", { params });
  const results = response.data.results.map((role) => ({
    ...role,
    role_id: role.id,
    role_name: role.name,
  }));
  return { ...response, data: { ...response.data, results } };
};

export const AddRoles = ({ role_name }) =>
  api.post("/auth/roles/", { name: role_name.trim() });

export const EditRoles = (id, { role_name }) =>
  api.put(`/auth/roles/${id}/`, { name: role_name.trim() });

export const DeleteRoles = (id) => api.delete(`/auth/roles/${id}/`);

import Card from "@/components/ui/Card";
import Textinput from "@/components/ui/Textinput";
import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { useForm } from "react-hook-form";
import { showToast } from "@/utils/showToast";
import { AddRoles, EditRoles } from "@/axios/userManagement/role";

const Edit = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isupdate = "false", data = {} } = location.state ?? {};
  const isUpdate = isupdate === "true";

  const FormValidationSchema = yup
    .object({
      role_name: yup.string().trim().max(150).required("Nama role wajib diisi"),
    })
    .required();

  const {
    register,
    formState: { errors, isSubmitting },
    setError,
    handleSubmit,
  } = useForm({
    resolver: yupResolver(FormValidationSchema),
    mode: "all",
  });

  const handleCancel = () => {
    navigate(-1);
  };

  const onSubmit = async (values) => {
    try {
      const response = isUpdate
        ? await EditRoles(data.role_id, values)
        : await AddRoles(values);
      showToast("Berhasil", "Role tersimpan.", "success");
      navigate(isUpdate ? "/role-user" : "/role-menu?role=" + response.data.id, { replace: true });
    } catch (error) {
      setError("role_name", {
        message: error.response?.data?.name?.[0] || "Nama role tidak dapat disimpan.",
      });
    }
  };

  return (
    <div>
      <Card title={isUpdate ? "Ubah role" : "Tambah role"}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Textinput
            name="role_name"
            label="Role"
            id="role_name"
            type="text"
            placeholder="Nama role"
            register={register}
            error={errors.role_name}
            defaultValue={isUpdate ? data.role_name : ""}
          />
          <div className="ltr:text-right rtl:text-left space-x-3">
            <button
              type="button"
              className="btn text-center"
              onClick={handleCancel}
            >
              Batal
            </button>
            <button className="btn btn-dark text-center" type="submit" disabled={isSubmitting}>
              Simpan role
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
};

export default Edit;

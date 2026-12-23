import { useFeatureActions } from "@/utils/useFeatureActions";
import Card from "@/components/ui/Card";
import Textinput from "@/components/ui/Textinput";
import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { useForm } from "react-hook-form";
import { showToast } from "@/utils/showToast";
import { AddCabang, EditCabang } from "@/axios/referensi/cabang";

const Edit = () => {
  const navigate = useNavigate();
  const grants = useFeatureActions("branch");
  const location = useLocation();
  const { isupdate = "false", data = {} } = location.state ?? {};
  const isUpdate = isupdate === "true";
  const FormValidationSchema = yup
    .object({
      name: yup.string().required("Nama Cabang is required"),
    })
    .required();

  const {
    register,
    control,
    reset,
    formState: { errors },
    handleSubmit,
  } = useForm({
    resolver: yupResolver(FormValidationSchema),
    mode: "all",
  });

  const handleCancel = () => {
    navigate(-1);
  };

  const handleAdd = (data) => {
    AddCabang(data).then((res) => {
      if (!res) return showToast("Gagal", "Perubahan tidak tersimpan.", "error");
      if (res.status)
        showToast("Added!", "Your file has been Added.", "success").then(() =>
          navigate(-1)
        );
    });
  };

  // edit event
  const handleUpdate = (updatedData) => {
    EditCabang(data.branch_id, updatedData).then((res) => {
      if (!res) return showToast("Gagal", "Perubahan tidak tersimpan.", "error");
      if (res.status)
        showToast("Edited!", "Your file has been Edited.", "success").then(() =>
          navigate(-1)
        );
    });
  };

  const onSubmit = (data) => {
    const updatedEvent = {
      ...data,
      name: data.name,
    }; // Create the updated todo object

    if (isUpdate) {
      handleUpdate(updatedEvent);
    } else {
      handleAdd({
        name: data.name,
      });
    }
  };

  if (grants.management) {
    const editRoute = /\/edit\/?$/i.test(location.pathname);
    if (editRoute !== isUpdate || (isUpdate ? !grants.change || !data.branch_id : !grants.add)) {
      return <div role="alert">Aksi tidak tersedia. Buka kembali dari daftar.</div>;
    }
  }

  return (
    <div>
      <Card title={`${isUpdate ? "Update" : "Add"} Cabang`}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 ">
          <Textinput
            name="name"
            label="Nama Cabang"
            id="name"
            type="text"
            placeholder="Masukan Nama Cabang"
            register={register}
            error={errors.name}
            defaultValue={isUpdate ? data.name : ""}
          />
          <div className="ltr:text-right rtl:text-left  space-x-3">
            <button
              type="button"
              className="btn text-center"
              onClick={() => handleCancel()}
            >
              batal
            </button>
            <button className="btn btn-dark  text-center">
              {isUpdate ? "Update" : "Add"} Cabang
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
};

export default Edit;

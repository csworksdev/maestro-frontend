import Card from "@/components/ui/Card";
import Textinput from "@/components/ui/Textinput";
import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { useForm } from "react-hook-form";
import Swal from "sweetalert2";
import { AddKolam, EditKolam } from "@/axios/referensi/kolam";
import Textarea from "@/components/ui/Textarea";
import Select from "@/components/ui/Select";
import { getCabangAll } from "@/axios/referensi/cabang";
import Loading from "@/components/Loading";

const Edit = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isupdate = "false", data = {} } = location.state ?? {};
  const isUpdate = isupdate === "true";
  const [branchOption, setBranchOption] = useState([]);
  const [loading, setLoading] = useState(true);

  const FormValidationSchema = yup
    .object({
      name: yup.string().required("Nama Kolam is required"),
      is_active: yup.boolean().required(),
      entry_fee: yup.number().typeError("Biaya masuk harus berupa angka").min(0, "Biaya masuk tidak boleh negatif").required("Biaya masuk wajib diisi"),
      pengantar_fee: yup.number().typeError("Biaya pengantar harus berupa angka").min(0, "Biaya pengantar tidak boleh negatif").required("Biaya pengantar wajib diisi"),
    })
    .required();

  const {
    register,
    control,
    reset,
    formState: { errors },
    handleSubmit,
    setValue,
  } = useForm({
    resolver: yupResolver(FormValidationSchema),
    mode: "all",
    defaultValues: {
      is_active: data.is_active ?? true,
      entry_fee: data.entry_fee ?? 0,
      pengantar_fee: data.pengantar_fee ?? 0,
    },
  });

  const handleCancel = () => {
    navigate(-1);
  };

  useEffect(() => {
    const params = {
      page: 1,
      page_size: 50,
    };
    getCabangAll(params).then((res) => {
      const fetchedBranch = res.data.results;
      const mappedOption = fetchedBranch.map((item) => ({
        value: item.branch_id,
        label: item.name,
      }));
      setBranchOption(mappedOption);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (isUpdate && data.branch) {
      setValue("branch", data.branch);
    }
  }, [isUpdate, data, setValue]);

  const handleAdd = (data) => {
    AddKolam(data).then((res) => {
      if (res.status) {
        Swal.fire("Added!", "Your file has been added.", "success").then(() =>
          navigate(-1)
        );
      }
    });
  };

  const handleUpdate = (updatedData) => {
    EditKolam(data.pool_id, updatedData)
      .then(() => Swal.fire("Tersimpan", "Data kolam berhasil diperbarui.", "success"))
      .then(() => navigate(-1))
      .catch((error) =>
        Swal.fire(
          "Kolam belum diperbarui",
          error.response?.data?.message ?? "Gagal menyimpan perubahan kolam.",
          "error",
        ),
      );
  };

  const onSubmit = (data) => {
    const updatedEvent = {
      ...data,
      name: data.name,
      address: data.address,
      phone: data.phone,
      branch: data.branch,
      entry_fee: Number(data.entry_fee),
      pengantar_fee: Number(data.pengantar_fee),
    };

    if (isUpdate) {
      handleUpdate(updatedEvent);
    } else {
      handleAdd(updatedEvent);
    }
  };

  if (loading) {
    return <Loading />; // Show a loading spinner while data is being fetched
  }

  return (
    <Card title={`${isUpdate ? "Update" : "Add"} Kolam`}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Textinput
          name="name"
          label="Nama Kolam"
          type="text"
          placeholder="Masukan Nama Kolam"
          register={register}
          error={errors.name?.message}
          defaultValue={isUpdate ? data.name : ""}
        />
        <Textarea
          name="address"
          label="Alamat Kolam"
          type="text"
          placeholder="Alamat Kolam"
          register={register}
          error={errors.address?.message}
          defaultValue={isUpdate ? data.address : ""}
        />
        <Textinput
          name="phone"
          label="No. Telepon"
          type="text"
          placeholder="No. Telepon"
          register={register}
          error={errors.phone?.message}
          defaultValue={isUpdate ? data.phone : ""}
          isMask={true}
          options={{
            blocks: [4, 4, 5],
            delimiter: " ",
            numericOnly: true,
          }}
        />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Textinput
            name="entry_fee"
            label="Biaya Masuk Kolam"
            type="number"
            placeholder="Masukkan biaya masuk kolam"
            register={register}
            error={errors.entry_fee?.message}
            min="0"
          />
          <Textinput
            name="pengantar_fee"
            label="Biaya Pengantar"
            type="number"
            placeholder="Masukkan biaya pengantar"
            register={register}
            error={errors.pengantar_fee?.message}
            min="0"
          />
        </div>
        <Select
          name="branch"
          label="Cabang"
          placeholder="Pilih Cabang"
          register={register}
          error={errors.branch?.message}
          options={branchOption}
          defaultValue={isUpdate ? data.branch : ""}
        />
        <Textarea
          name="notes"
          label="Catatan"
          type="text"
          placeholder="Catatan"
          register={register}
          error={errors.notes?.message}
          defaultValue={isUpdate ? data.notes : ""}
        />
        <label className="flex items-center gap-2">
          <input type="checkbox" {...register("is_active")} />
          Kolam aktif
        </label>
        <div className="ltr:text-right rtl:text-left space-x-3">
          <button
            type="button"
            className="btn text-center"
            onClick={() => handleCancel()}
          >
            batal
          </button>
          <button className="btn btn-dark text-center" type="submit">
            {isUpdate ? "Update" : "Add"} Kolam
          </button>
        </div>
      </form>
    </Card>
  );
};

export default Edit;

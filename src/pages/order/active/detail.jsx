import { useFeatureActions } from "@/utils/useFeatureActions";
import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import Swal from "sweetalert2";
import { showToast } from "@/utils/showToast";
import * as yup from "yup";
import { DateTime } from "luxon";
import Flatpickr from "react-flatpickr";
import {
  EditOrderDetail,
  GetOrderDetailByOrderId,
} from "@/axios/masterdata/orderDetail";
import { getOrderById } from "@/axios/masterdata/order";
import Loading from "@/components/Loading";
import Card from "@/components/ui/Card";
import Textinput from "@/components/ui/Textinput";
import Button from "@/components/ui/Button";
import Select from "@/components/ui/Select";
import { hari, jam } from "@/constant/jadwal-default";
import Checkbox from "@/components/ui/Checkbox";
import Textarea from "@/components/ui/Textarea";

const DetailOrder = ({
  state = null,
  updateParentData = null,
  fromRekap = false,
}) => {
  const navigate = useNavigate();
  const grants = useFeatureActions("order");
  const location = useLocation();
  const [data, setData] = useState(location.state ?? state.data);

  const [detailList, setDetailList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingDetailId, setUpdatingDetailId] = useState(null);

  const schema = yup.object().shape({}).required();

  const {
    register,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(schema),
    mode: "all",
  });

  // Load order details
  useEffect(() => {
    const loadOrderParent = async () => {
      try {
        const response = await getOrderById(data.order_id);
        if (response.status) {
          const updateData = response.data.results.map((item) => ({
            ...item,
            listname: item.students.map((i) => i.student_fullname).join(", "),
          }));

          // response = {
          //   ...response,
          //   data: {
          //     ...response.data,
          //     results: updateData,
          //   },
          // };
          response.data = { ...response.data, results: updateData };
          setData(response.data.results[0]);
          loadOrderDetails();
        }
      } catch (error) {
        showToast("Error", "Failed to load reference data.", "error");
      } finally {
        setLoading(false);
      }
    };

    const loadOrderDetails = async () => {
      try {
        const response = await GetOrderDetailByOrderId(data.order_id);
        setDetailList(
          response.data.results.slice().sort((a, b) => a.meet - b.meet)
        );
      } catch (error) {
        showToast("Error", "Failed to load reference data.", "error");
      } finally {
        setLoading(false);
      }
    };
    if (fromRekap) loadOrderParent();
    else loadOrderDetails();
  }, [data.order_id]);

  if (loading) return <Loading />;

  // Update order detail
  const updateOrderDetail = async (updatedData) => {
    try {
      setUpdatingDetailId(updatedData.order_detail_id);
      const response = await EditOrderDetail(
        updatedData.order_detail_id,
        updatedData
      );
      if (response?.status) {
        updateParentData?.(updatedData);
        updateListData(updatedData);
        await showToast({
          title: "Berhasil diperbarui",
          text: `Data pertemuan ke-${updatedData.meet} berhasil disimpan.`,
          icon: "success",
        });
        return true;
      }
      throw new Error("Server tidak mengembalikan status pembaruan yang valid.");
    } catch (error) {
      console.error("Error updating order detail:", error);
      await showToast({
        icon: "error",
        title: "Update gagal",
        text:
          error?.response?.data?.message ||
          error?.message ||
          "Data pertemuan gagal diperbarui. Silakan coba lagi.",
      });
      return false;
    } finally {
      setUpdatingDetailId(null);
    }
  };

  const updateListData = (newData) => {
    const data = [...detailList];

    let temp = data.map((item) => ({
      ...item,
      is_paid:
        item.order_detail_id === newData.order_detail_id
          ? newData.is_paid ?? item.is_paid
          : item.is_paid,
      is_presence:
        item.order_detail_id === newData.order_detail_id
          ? newData.is_presence
          : item.is_presence,
      jam:
        item.order_detail_id === newData.order_detail_id
          ? newData.real_time
          : item.jam,
      real_date:
        item.order_detail_id === newData.order_detail_id
          ? newData.real_date
          : item.real_date,
    }));

    setDetailList(temp);
  };

  // MeetCard Component
  const MeetCard = ({ params }) => {
    const schema = yup.object().shape({}).required();

    const {
      register,
      handleSubmit,
      setValue,
      watch,
      formState: { errors },
    } = useForm({
      resolver: yupResolver(schema),
      mode: "all",
    });

    useEffect(() => {
      if (params.schedule_date) {
        setValue(
          "schedule_date",
          DateTime.fromISO(params.schedule_date).toISODate()
        );
      }
      if (params.real_date) {
        setValue("real_date", DateTime.fromISO(params.real_date).toISODate());
      }
      setValue("is_presence", params.is_presence); // Initialize checkbox state
      setValue("is_paid", params.is_paid); // Initialize checkbox state
    }, [params, setValue]);

    const onSubmit = async (formData) => {
      if (!grants.change) return;
      let updatedData = {
        order_detail_id: params.order_detail_id,
        schedule_date: DateTime.fromISO(formData.schedule_date).toFormat(
          "yyyy-MM-dd"
        ),
        jam: formData.jam,
        is_presence: formData.is_presence, // Checkbox state
        ...(grants.can("pay") ? { is_paid: formData.is_paid } : {}),
        real_date: null,
        presence_day: null,
        meet: formData.meet,
      };

      if (formData.is_presence) {
        updatedData = {
          ...updatedData,
          real_date: DateTime.fromISO(formData.real_date).toFormat(
            "yyyy-MM-dd"
          ),
          presence_day: DateTime.fromISO(formData.real_date).toFormat(
            "yyyy-MM-dd"
          ),
        };
      }

      if (formData.is_presence && !formData.real_date) {
        await showToast({
          icon: "warning",
          title: "Data belum lengkap",
          text: "Tanggal absensi pelatih wajib diisi ketika status kehadiran aktif.",
        });
        return;
      }

      const confirmation = await Swal.fire({
        icon: "warning",
        title: `Update pertemuan ke-${params.meet}?`,
        html: `Pastikan data sudah benar.<br/><small>Kehadiran: <b>${formData.is_presence ? "Hadir" : "Tidak hadir"}</b> &bull; Pembayaran: <b>${formData.is_paid ? "Sudah dibayar" : "Belum dibayar"}</b></small>`,
        showCancelButton: true,
        confirmButtonText: "Ya, update",
        cancelButtonText: "Batal",
        reverseButtons: true,
      });

      if (confirmation.isConfirmed) await updateOrderDetail(updatedData);
    };

    return (
      <Card title={`Pertemuan Ke: ${params.meet}`}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="hidden">
            <label className="form-label" htmlFor="schedule_date">
              Tanggal Latihan
            </label>
            <Flatpickr
              value={params.schedule_date} // Display parsed date
              options={{
                // maxDate: DateTime.now().toFormat("yyyy-MM-dd"),
                disableMobile: true,
                allowInput: true,
                altInput: true,
                altFormat: "d F Y",
              }}
              className="form-control py-2"
              onChange={(dates) => {
                if (dates && dates[0]) {
                  setValue(
                    "schedule_date",
                    DateTime.fromJSDate(dates[0]).toISODate() // Convert to ISO for consistency
                  );
                }
              }}
            />
            {errors.schedule_date && (
              <p className="error-message">{errors.schedule_date.message}</p>
            )}
          </div>
          <div>
            <label className="form-label" htmlFor="real_date">
              Tanggal Absensi Pelatih
            </label>
            <Flatpickr
              defaultValue={params.real_date}
              options={{
                maxDate: DateTime.now().toFormat("yyyy-MM-dd"),
                disableMobile: true,
                allowInput: true,
                altInput: true,
                altFormat: "d F Y",
              }}
              className="form-control py-2"
              onChange={(dates) => {
                if (dates && dates[0]) {
                  setValue(
                    "real_date",
                    DateTime.fromJSDate(dates[0]).toISODate()
                  );
                }
              }}
            />
            {errors.real_date && (
              <p className="error-message">{errors.real_date.message}</p>
            )}
          </div>
          <Select
            name="jam"
            label="Jam"
            placeholder="Pilih Jam"
            register={register}
            error={errors.jam?.message}
            options={jam}
            defaultValue={params.time}
            onChange={(e) => setValue("jam", e.target.value)}
          />
          {/* di hide dulu bisi ada yang ngedit sembarangan*/}
          <div>
            <label className="form-label" htmlFor="is_presence">
              Kehadiran
            </label>
            <Checkbox
              name="is_presence"
              label={"Hadir"}
              value={watch("is_presence")}
              onChange={(e) => setValue("is_presence", e.target.checked)}
            />
          </div>
          <div>
            <label className="form-label" htmlFor="is_presence">
              Pembayaran
            </label>
            <Checkbox
              name="is_paid"
              disabled={!grants.can("pay")}
              label={"Sudah dibayar"}
              value={watch("is_paid")}
              onChange={(e) => setValue("is_paid", e.target.checked)}
            />
          </div>
          <div className="hidden">
            <label className="form-label" htmlFor="meet">
              Pertemuan
            </label>
            <Textinput
              name="meet"
              label={"Sudah dibayar"}
              value={watch("meet")}
              defaultValue={params.meet}
              register={register}
              error={errors.promo?.message}
            />
          </div>
          <div className="ltr:text-right rtl:text-left space-x-3">
            {/* {params.is_paid ? (
              <span>Pertemuan sudah dibayar</span>
            ) : params.is_presence ? (
              <span>Pelatih sudah absen</span>
            ) : (
              <Button type="submit">Update</Button>
            )} */}
            <Button
              type="submit"
              isLoading={updatingDetailId === params.order_detail_id}
              disabled={!grants.change || Boolean(updatingDetailId)}
            >
              Update
            </Button>
          </div>
        </form>
      </Card>
    );
  };

  // OrderMaster Component
  const OrderMaster = ({ params }) => (
    <Card>
      <div className="grid grid-cols-2 gap-4">
        <OrderField label="Order ID" value={params.order_id} />
        <OrderField label="Nama Pelatih" value={params.trainer_name} />
        {/* <OrderField label="Siswa" value={params.listname} /> */}
        <Textarea
          name={"siswa"}
          label={"Siswa"}
          register={register}
          defaultValue={(params.listname || "").replace(", ", `\n`)}
          disabled={true}
        />
        <OrderField label="Produk" value={params.product_name} />
        <OrderField label="Kolam" value={params.pool_name} />
        <OrderField label="Hari" value={params.day} />
        <OrderField label="Jam" value={params.time} />
      </div>
    </Card>
  );

  // Reusable OrderField Component
  const OrderField = ({ label, value }) => (
    <Textinput
      name={label.toLowerCase().replace(" ", "_")}
      label={label}
      type="text"
      register={register}
      defaultValue={value}
      disabled={true}
    />
  );

  return (
    <>
      {/* <Button
        text="Kembali"
        onClick={(e) => {
          e.preventDefault();
          navigate(-1);
        }}
        type="button"
        className="bg-primary-500 text-white mb-4"
        icon="heroicons-outline:arrow-uturn-left"
      /> */}
      <div className="grid grid-cols-1 gap-4">
        <OrderMaster params={data} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 auto-rows-fr">
          {detailList.map((item, index) => (
            <MeetCard key={index} params={item} />
          ))}
        </div>
      </div>
    </>
  );
};

export default DetailOrder;

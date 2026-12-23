import React, { useEffect, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { useForm } from "react-hook-form";
import { showToast } from "@/utils/showToast";
import AsyncSelect from "react-select/async";
import Select from "@/components/ui/Select";
import Flatpickr from "react-flatpickr";
import { DateTime } from "luxon";
import Card from "@/components/ui/Card";
import Textinput from "@/components/ui/Textinput";
import Loading from "@/components/Loading";
import Radio from "@/components/ui/Radio";
import { EditOrder, FindAvailableTrainer } from "@/axios/masterdata/order";
import { getProdukPool } from "@/axios/masterdata/produk";
import {
  getSiswaAll,
  getSiswaByBranch,
  searchSiswa,
} from "@/axios/masterdata/siswa";
import { getKolamByBranch } from "@/axios/referensi/kolam";
import {
  AddOrderDetail,
  EditOrderDetail,
  EditOrderDetailByOrderId,
} from "@/axios/masterdata/orderDetail";
import { UpdateTrainerSchedule } from "@/axios/masterdata/trainerSchedule";
import { getCabangAll } from "@/axios/referensi/cabang";
import { hari, jam, gender } from "@/constant/jadwal-default";
import Textarea from "@/components/ui/Textarea";
import Button from "@/components/ui/Button";

const Edit = ({ state, onClose = null }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const data = location.state ?? state.data;
  const [productData, setProductData] = useState([]);
  const [kolamOption, setKolamOption] = useState([]);
  const [productOption, setProductOption] = useState([]);
  const [studentOption, setStudentOption] = useState([]);
  const [selectedStudents, setSelectedStudents] = useState([]);
  const [defaultStudentOptions, setDefaultStudentOptions] = useState([]);
  const [trainerOption, setTrainerOption] = useState([]);
  const [orderDetail, setOrderDetail] = useState([]);
  const [selectGenderOption, setSelectGenderOption] = useState("L");
  const [selectProductOption, setSelectProductOption] = useState("");
  const [loading, setLoading] = useState(true);
  const [filterTrainerByBranch, setFilterTrainerByBranch] = useState("");
  const [filterTrainerByPool, setFilterTrainerByPool] = useState("");
  const [filterTrainerByDay, setFilterTrainerByDay] = useState("Senin");
  const [filterTrainerByTime, setFilterTrainerByTime] = useState("09.00");
  const [filterTrainerByGender, setFilterTrainerByGender] = useState("L");
  const [filterTrainerParams, setFilterTrainerParams] = useState({
    day: "",
    time: "",
    gender: "",
    pool_id: "",
  });
  const [maxStudents, setMaxStudents] = useState(0);
  const [trainerList, setTrainerList] = useState([]);
  const [branchOption, setBranchOption] = useState([]);
  const [loadingError, setLoadingError] = useState(null);
  const [studentLoadingError, setStudentLoadingError] = useState(null);
  const [trainerLoadingError, setTrainerLoadingError] = useState(null);
  const [poolNotes, setPoolNotes] = useState(null);

  const FormValidationSchema = yup
    .object({
      branch: yup.string().required("Branch is required"),
      pool: yup.string().required("Pool is required"),
      day: yup.string().required("Day is required"),
      jam: yup.string().required("Time is required"),
      start_date: yup.date().required("Start date is required"),
      order_date: yup.date().required("Order date is required"),
      students: yup.array().min(1, "At least one student is required"),
      trainer: yup.string().required("Trainer is required"),
      product: yup.string().required("Product is required"),
    })
    .required();

  const {
    register,
    setValue,
    formState: { errors },
    handleSubmit,
  } = useForm({
    resolver: yupResolver(FormValidationSchema),
    mode: "all",
  });

  useEffect(() => {
    const loadReference = async () => {
      try {
        const params = { page: 1, page_size: 50 };
        const branchResponse = await getCabangAll(params);
        const branchOptions = branchResponse.data.results.map((item) => ({
          value: item.branch_id,
          label: item.name,
        }));
        setBranchOption(branchOptions);

        const pools = await handleBranchChange({ target: { value: data.branch } }, true);
        await handlePoolChange({ target: { value: data.pool } }, true, pools);

        setValue("day", data.day);
        handleHariOption({ target: { value: data.day } });
        setValue("jam", data.time);
        handleJamOption({ target: { value: data.time } });
        setSelectGenderOption(data.trainer_gender);

        setValue("promo", data.promo);
        const transformedStudents = data.students.map((student) => ({
          value: student.student_id,
          label: student.student_fullname,
        }));
        setMaxStudents(transformedStudents.length);

        setValue("order_date", data.order_date);
        setValue("start_date", data.start_date);
        setSelectedStudents(transformedStudents);
        setValue("students", transformedStudents);
        setValue("trainer", data.trainer);

        // setvalue product
        setValue("product", data.product);
      } catch (error) {
        setLoadingError(error);
        // Swal.fire("Error", "Failed to load reference data.", "error");
      } finally {
        setLoading(false);
      }
    };

    loadReference();
    // Empty dependency array ensures this effect runs only once on mount
  }, []); // <-- This effect should only run once when the component mounts

  const handleCancel = () => {
    onClose();
  };

  const handleUpdate = (updatedData) => {
    EditOrder(data.order_id, updatedData)
      .then((res) => {
        if (res.status) {
          onClose();
          showToast({
            title: "Edited!",
            text: "Your order has been updated.",
            icon: "success",
            timer: 1000,
            position: "top-end",
          });
        }
      })
      .catch((error) => {
        showToast("Error", "Failed to update order.", "error");
      });
  };

  const onSubmit = (newData) => {
    const product = productData.find((item) => item.product_id === newData.product);
    if (!product) {
      showToast("Pilih produk", "Pilih produk untuk kolam yang dipilih.", "warning");
      return;
    }
    const trainer = trainerList.find((i) => i.trainer_id === newData.trainer);
    const updatedData = {
      // ...data,
      order_id: newData.order_id,
      order_date: DateTime.fromJSDate(newData.order_date).toFormat(
        "yyyy-MM-dd"
      ),
      product: product.product_id,
      promo: newData.promo,
      is_finish: newData.is_finish,
      price: product.price,
      // is_paid: newData.is_paid,
      students: selectedStudents.map((student) => ({
        student_id: student.value,
      })),
      start_date: DateTime.fromJSDate(newData.start_date).toFormat(
        "yyyy-MM-dd"
      ),
      trainer: newData.trainer,
      pool: newData.pool,
      package: product.package,
      ...(trainer &&
      trainer.precentage_fee !== undefined &&
      trainer.precentage_fee !== null
        ? {
            trainer_percentage: parseInt(trainer.precentage_fee),
            company_percentage: 100 - parseInt(trainer.precentage_fee),
          }
        : {}),
      branch: newData.branch ?? newData.branch,
      day: newData.day,
      time: newData.jam,
      grand_total: selectedStudents.length * product.price,
    };

    handleUpdate(updatedData);
  };

  const handleBranchChange = async (e, keepOrderPool = false) => {
    const branch_id = e.target.value;
    setValue("branch", branch_id);
    if (!keepOrderPool) {
      setValue("pool", "");
      setValue("product", "");
      setSelectProductOption("");
      setProductOption([]);
      setProductData([]);
      setFilterTrainerByPool("");
      setPoolNotes(null);
    }
    setFilterTrainerByBranch(branch_id);
    try {
      const params = {
        page: 1,
        page_size: 50,
      };
      const kolamResponse = await getKolamByBranch(branch_id, params);
      const studentResponse = await getSiswaByBranch(branch_id, params);
      const kolamOption = kolamResponse.data.results.map((item) => ({
        value: item.pool_id,
        label: item.name,
        notes: item.notes,
      }));

      if (branch_id === data.branch && data.pool && !kolamOption.some(({ value }) => value === data.pool)) {
        kolamOption.push({ value: data.pool, label: data.pool_name ?? "Kolam order saat ini" });
      }

      const studentOptions = studentResponse.data.results.map((item) => ({
        value: item.student_id,
        label: item.fullname,
      }));

      data.students.map((item) => {
        studentOptions.push({
          value: item.student_id,
          label: item.student_fullname,
        });
      });

      setKolamOption(kolamOption);
      setStudentOption(studentOptions);
      setDefaultStudentOptions(studentOptions.slice(0, 10));

      return kolamOption;
    } catch (error) {
      setLoadingError(error);
      showToast("Error", "Failed to load branch data.", "error");
      return [];
    }
  };

  const handleProductChange = (e, productList = productData) => {
    setSelectProductOption(e.target.value);
    setValue("product", e.target.value);
    const findData = productList.find(
      (item) => item.product_id === e.target.value
    );
    if (!findData) return;
    setMaxStudents(findData.max_student);
    createDetail(findData);
  };

  const handlePoolChange = async (e, keepOrderProduct = false, pools = kolamOption) => {
    const poolId = e.target.value;
    setValue("pool", poolId);
    setValue("product", "");
    setSelectProductOption("");
    setProductOption([]);
    setProductData([]);
    setFilterTrainerByPool(poolId);
    setPoolNotes(pools.find((item) => item.value === poolId)?.notes ?? null);
    if (!poolId) return;

    try {
      const response = await getProdukPool(poolId);
      const products = [...(response.data.results ?? [])];
      if (poolId === data.pool && data.product && !products.some(({ product_id }) => product_id === data.product)) {
        products.push({
          product_id: data.product,
          name: data.product_name ?? "Produk order saat ini",
          price: data.price,
          package: data.package,
          max_student: data.package_student ?? data.students.length,
        });
      }

      setProductData(products);
      setProductOption(products.map((item) => ({
        value: item.product_id,
        label: item.name,
        price: item.price,
      })));
      if (keepOrderProduct && data.product) {
        handleProductChange({ target: { value: data.product } }, products);
      }
    } catch (error) {
      setLoadingError(error);
      showToast("Error", "Failed to load pool data.", "error");
    }
  };

  const handleGenderOption = useCallback((e) => {
    setSelectGenderOption(e.target.value);
    setFilterTrainerByGender(e.target.value);
  }, []);

  const handleHariOption = useCallback((e) => {
    setFilterTrainerByDay(e.target.value);
  }, []);

  const handleJamOption = useCallback((e) => {
    setFilterTrainerByTime(e.target.value);
  }, []);

  useEffect(() => {
    setFilterTrainerParams((prevParams) => ({
      ...prevParams,
      pool_id: filterTrainerByPool,
    }));
  }, [filterTrainerByPool]);

  useEffect(() => {
    setFilterTrainerParams((prevParams) => ({
      ...prevParams,
      gender: filterTrainerByGender,
      day: filterTrainerByDay,
      time: filterTrainerByTime,
    }));
  }, [filterTrainerByGender, filterTrainerByDay, filterTrainerByTime]);

  useEffect(() => {
    if (filterTrainerByBranch) {
      const filterTrainer = async () => {
        setTrainerOption([]);
        try {
          const trainerResponse = await FindAvailableTrainer(
            filterTrainerParams
          );
          const trainerOptions = trainerResponse.data.results.map((item) => ({
            value: item.trainer_id,
            label: item.fullname,
          }));
          if (!trainerOptions.some((option) => option.value === data.trainer)) {
            trainerOptions.push({
              value: data.trainer,
              label: data.trainer_name,
            });
          }
          setTrainerList(trainerResponse.data.results);
          setTrainerOption(trainerOptions);
        } catch (error) {
          setTrainerLoadingError(error);
          showToast("Error", "Failed to load trainers.", "error");
        }
      };
      filterTrainer();
    }
  }, [
    filterTrainerParams,
    filterTrainerByBranch,
    data.trainer,
    data.trainer_name,
  ]);

  const createDetail = (params) => {
    setOrderDetail([]);
    const { meetings } = params;
    let temp = [];
    let baseOrderDetail = {
      day: filterTrainerByDay,
      time: filterTrainerByTime,
      is_presence: false,
      is_paid: false,
    };

    for (let index = 1; index <= meetings; index++) {
      temp.push({
        ...baseOrderDetail,
        meet: index,
      });
    }
    setOrderDetail(temp);
  };

  const handleStudentChange = useCallback(
    (selectedOptions) => {
      if (selectedOptions.length <= maxStudents) {
        setSelectedStudents(selectedOptions);
      } else {
        showToast(
          "Limit Exceeded",
          `You can only select up to ${maxStudents} students.`,
          "warning"
        );
      }
    },
    [maxStudents]
  );

  const loadOptions = async (inputValue, callback) => {
    try {
      const response = await searchSiswa({ search: inputValue });
      const students = response.data.results.map((student) => ({
        value: student.student_id,
        label: student.fullname,
      }));
      callback(students);
    } catch (error) {
      setStudentLoadingError(error);
      showToast("Error", "Failed to load student options.", "error");
      callback([]);
    }
  };

  const StudentDefaultOptions = async () => {
    try {
      const response = await getSiswaAll({
        page_size: 10,
      });
      const students = response.data.results.map((student) => ({
        value: student.student_id,
        label: student.fullname,
      }));

      setDefaultStudentOptions(students);
    } catch (error) {
      setStudentLoadingError(error);
      showToast("Error", "Failed to load default students.", "error");
    }
  };

  useEffect(() => {
    StudentDefaultOptions();
  }, []);

  if (loading) {
    return <Loading />;
  }

  return (
    <>
      <Button
        text="Kembali"
        onClick={(e) => {
          e.preventDefault();
          navigate(-1);
        }}
        type="button"
        className="bg-primary-500 text-white mb-4"
        icon="heroicons-outline:arrow-uturn-left"
      />
      <div className="flex flex-col gap-5">
        <Card>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* {loadingError && (
            <p className="error-message">{loadingError.message}</p>
          )} */}
            <Select
              name="branch"
              label="Cabang"
              placeholder="Pilih Cabang"
              register={register}
              error={errors.branch?.message}
              options={branchOption}
              defaultValue={""}
              onChange={handleBranchChange}
            />
            <Select
              name="pool"
              label="Kolam"
              placeholder="Pilih Kolam"
              register={register}
              error={errors.pool?.message}
              options={kolamOption}
              defaultValue={""}
              onChange={handlePoolChange}
            />
            <Textarea
              name="notes"
              label="Catatan"
              type="text"
              register={register}
              placeholder=""
              value={poolNotes}
              defaultValue={poolNotes ?? " "}
              disabled
            />
            <div className="grid grid-cols-2 gap-4">
              <Select
                name="day"
                label="Hari"
                placeholder="Pilih Hari"
                register={register}
                error={errors.day?.message}
                options={hari}
                defaultValue={"Senin"}
                onChange={(date) => handleHariOption(date)}
              />
              <Select
                name="jam"
                label="Jam"
                placeholder="Pilih Jam"
                register={register}
                error={errors.jam?.message}
                options={jam}
                defaultValue={"09.00"}
                onChange={(time) => handleJamOption(time)}
              />
            </div>
            <div className="flex flex-wrap space-x-5">
              <label className="form-label" htmlFor="gender">
                Gender Pelatih
              </label>
              {gender.map((option) => (
                <Radio
                  key={option.value}
                  label={option.label}
                  name="gender"
                  value={option.value}
                  checked={selectGenderOption === option.value}
                  onChange={handleGenderOption}
                />
              ))}
            </div>
            <div className="flex flex-wrap space-x-5">
              <label className="form-label" htmlFor="product">
                Product
              </label>
              <div className="flex flex-col">
                {productOption.map((option) => (
                  <Radio
                    key={option.value}
                    label={
                      option.label +
                      " - Rp. " +
                      new Intl.NumberFormat("id-ID").format(option.price)
                    }
                    name="product"
                    value={option.value}
                    checked={selectProductOption === option.value}
                    onChange={handleProductChange}
                  />
                ))}
              </div>
            </div>
            {/* <div className="hidden"> */}
            <div>
              <label className="form-label" htmlFor="order_date">
                Tanggal Order
              </label>
              <Flatpickr
                defaultValue={data.order_date}
                name="order_date"
                options={{
                  disableMobile: true,
                  allowInput: true,
                  altInput: true,
                  altFormat: "d F Y",
                }}
                className="form-control py-2"
                onChange={(date) => setValue("order_date", date[0])}
                readOnly={false}
              />
              {errors.order_date && (
                <p className="error-message">{errors.order_date.message}</p>
              )}
            </div>
            <div className="hidden">
              <label className="form-label" htmlFor="start_date">
                Tanggal Mulai
              </label>
              <Flatpickr
                value={data.start_date}
                name="start_date"
                options={{
                  dateFormat: "d F Y",
                  disableMobile: "true",
                  allowInput: true,
                }}
                className="form-control py-2"
                onChange={(date) => setValue("start_date", date[0])}
                disabled={false}
              />
              {errors.start_date && (
                <p className="error-message">{errors.start_date.message}</p>
              )}
            </div>

            <Textinput
              name="promo"
              label="Promo"
              type="text"
              placeholder="Masukan promo"
              register={register}
              error={errors.promo?.message}
              defaultValue={data.promo ?? ""}
            />
            <div>
              <label className="form-label" htmlFor="students">
                Siswa
              </label>
              <AsyncSelect
                name="students"
                label="Siswa"
                placeholder="Pilih Siswa"
                isMulti
                defaultOptions={defaultStudentOptions}
                loadOptions={loadOptions}
                value={selectedStudents}
                onChange={handleStudentChange}
                isOptionDisabled={() => selectedStudents.length >= maxStudents}
              />
              {studentLoadingError && (
                <p className="error-message">{studentLoadingError.message}</p>
              )}
              {errors.students && (
                <p className="error-message">{errors.students.message}</p>
              )}
            </div>
            <Select
              name="trainer"
              label="Pelatih"
              placeholder={
                trainerOption.length == 0
                  ? "Pelatih tidak tersedia"
                  : "Pilih pelatih"
              }
              register={register}
              error={errors.trainer?.message}
              options={trainerOption}
              defaultValue={data.trainer ?? ""}
            />
            {trainerLoadingError && (
              <p className="error-message">{trainerLoadingError.message}</p>
            )}
            <div className="ltr:text-right rtl:text-left space-x-3">
              <div className="btn-group">
                <button type="button" className="btn" onClick={handleCancel}>
                  Batal
                </button>
                <button type="submit" className="btn btn-dark">
                  Update Order
                </button>
              </div>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
};

export default Edit;

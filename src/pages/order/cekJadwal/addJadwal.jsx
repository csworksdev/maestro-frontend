import React, { useEffect, useReducer, useState } from "react";
import Textinput from "@/components/ui/Textinput";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import Checkbox from "@/components/ui/Checkbox";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Icons from "@/components/ui/Icon";
import { DateTime } from "luxon";
import Select from "@/components/ui/Select";
import {
  AddSiswa,
  CheckDuplicateSiswa,
  getSiswaAll,
  searchSiswa,
} from "@/axios/masterdata/siswa";
import Loading from "@/components/Loading";
import { AddOrder } from "@/axios/masterdata/order";
import { toProperCase } from "@/utils";
import Flatpickr from "react-flatpickr";
import AsyncSelect from "react-select/async";
import { showToast } from "@/utils/showToast";
import { useAuthStore } from "@/redux/slicers/authSlice";

// status registrasi
const allStatus = [
  {
    value: "newreg",
    label: "Baru",
    price: 120000,
  },
  {
    value: "newregcikarang",
    label: "Baru Cikarang",
    price: 110000,
  },
  {
    value: "extend",
    label: "Perpanjangan",
    price: 0,
  },
  {
    value: "freereg",
    label: "Free",
    price: 0,
  },
  {
    value: "combo",
    label: "Combo",
    price: 300000,
  },
];

const isExistingStudent = (student) => Boolean(student?.student_id);

const getRegistrationStatus = (student, forceExtend = false) =>
  forceExtend ? "extend" : student?.reg_stat || "newreg";

const getIsNewRegistration = (student, forceExtend = false) =>
  getRegistrationStatus(student, forceExtend) !== "extend";

const AddJadwal = ({
  params,
  product,
  branch,
  isModalShow,
  reloadDataMaster,
}) => {
  // const [loadingError, setLoadingError] = useState(null);
  const FormValidationSchema = yup
    .object({
      order_date: yup.date().nullable().required("Tanggal order wajib diisi"),
    })
    .required();
  const [inputValue, setInputValue] = useState(params);
  const [selectedProduct, setSelectedProduct] = useState([]); // Initialize as an empty array for product objects
  const [isLoadingCheckDuplicate, setIsLoadingCheckDuplicate] = useState(false);
  const [selectedStudents, setSelectedStudents] = useState([]);
  const { user_id } = useAuthStore((state) => state.data);
  const [, forceUpdate] = useReducer((x) => x + 1, 0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // fetch old students
  const [defaultStudentOptions, setDefaultStudentOptions] = useState([]);
  const [studentLoadingError, setStudentLoadingError] = useState(null);
  const [maxStudents, setMaxStudents] = useState(5);
  const [selectedOldStudents, setSelectedOldStudents] = useState([]);

  const {
    register,
    setValue,
    formState: { errors },
    handleSubmit,
    control,
    reset,
    trigger,
    setError,
  } = useForm({
    resolver: yupResolver(FormValidationSchema),
    mode: "all",
    defaultValues: {
      students: [],
    },
  });

  // form repeater
  const { fields, append, remove } = useFieldArray({
    control,
    name: "students",
  });

  // #region Handle paste
  const [formList, setFormList] = useState([]);

  const handlePaste = async () => {
    try {
      setIsLoadingCheckDuplicate(true);

      const pastedData = await navigator.clipboard.readText();
      const rows = pastedData.trim().split("\n");

      const parsedRows = rows.map((row) => {
        const values = row.split("\t");
        return {
          student_id: "",
          fullname: toProperCase(String(values[2]).trim()) || "",
          nickname: toProperCase(String(values[3]).trim()) || "",
          gender: String(values[5]).trim() === "Laki-laki" ? "L" : "P",
          parent:
            values[4].length < 2
              ? toProperCase(String(values[2]).trim())
              : toProperCase(String(values[4]).trim()),
          phone: values[11] || "",
          address: values[10] || "-",
          pob: values[6] || "",
          dob: values[7]
            ? DateTime.fromFormat(values[7].trim(), "M/d/yyyy").toFormat(
                "yyyy-MM-dd",
              )
            : "",
          branch: branch,
          reg_stat: "",
          istrial: false,
        };
      });

      let data = parsedRows.map((item) => ({
        fullname: item.fullname,
        phone: item.phone,
      }));

      const check = await CheckDuplicateSiswa({ data }).then(
        (res) => res.data.results,
      );

      let oldStudents = [];
      for (let index = 0; index < check.length; index++) {
        if (check[index].student_id !== null) {
          parsedRows[index].student_id = check[index].student_id;
          parsedRows[index].reg_stat = "extend";
          parsedRows[index].fullname = check[index].fullname;
          oldStudents.push({
            student_id: check[index].student_id,
            is_new: parsedRows[index].reg_stat === "extend" ? false : true,
            fullname: check[index].fullname,
          });
        } else {
          parsedRows[index].reg_stat = "newreg";
          parsedRows[index].fullname = check[index].input_name;
        }
      }

      // 🟢 GABUNGKAN student lama dengan yang baru
      setSelectedStudents((prev) => [...prev, ...oldStudents]);

      // 🟢 GABUNGKAN form list lama dengan baru
      setFormList((prev) => [...prev, ...parsedRows]);

      // 🟢 Tambah ke react-hook-form
      parsedRows.forEach((row) => {
        append({
          student_id: row.student_id,
          fullname: row.fullname,
          nickname: row.nickname,
          gender: row.gender,
          parent: row.parent,
          phone: row.phone,
          address: row.address,
          pob: row.pob,
          dob: row.dob,
          reg_stat: row.reg_stat,
          istrial: false,
        });
      });
    } catch (error) {
      console.log(error);
    } finally {
      setIsLoadingCheckDuplicate(false);
    }
  };

  // #endregion handle paste

  // #region Submit form
  // submit student
  const submitNewStudent = async () => {
    const promises = formList
      .filter((item) => item.student_id === "")
      .map(async (item) => {
        const datasiswa = {
          fullname: item.fullname,
          nickname: item.nickname,
          gender: item.gender ?? "",
          parent: item.parent,
          phone: item.phone,
          address: item.address ?? "-",
          dob: item.dob,
          pob: item.pob,
          branch: item.branch,
        };

        const res = await AddSiswa(datasiswa);

        setFormList((prev) =>
          prev.map((x) =>
            x.fullname === res.data.message.fullname
              ? { ...x, student_id: res.data.message.student_id }
              : x,
          ),
        );

        return res.data.message;
      });

    return await Promise.all(promises);
  };

  const createOrders = async (newData) => {
    try {
      for (const product of selectedProduct) {
        const quantity = parseInt(product.qty, 10) || 0;
        for (let index = 0; index < quantity; index++) {
          const updatedData = {
            package: product.package,
            price: product.price,
            product: product.product_id,
            trainer: inputValue.trainer.trainer_id,
            pool: inputValue.pool.value,
            trainer_percentage: parseInt(inputValue.trainer_percentage),
            company_percentage: inputValue.company_percentage,
            branch: inputValue.branch,
            notes: "-",
            day: inputValue.day,
            time: inputValue.time,
            grand_total:
              (product.package_name === "trial"
                ? newData.students.filter((s) => s.istrial).length
                : newData.students.length) * product.price,
            create_by: user_id,
            created_at: DateTime.now(),
            is_finish: false,
            is_paid: "paid",
            start_date: DateTime.now().plus({ days: 7 }).toFormat("yyyy-MM-dd"),
            order_date: DateTime.fromJSDate(newData.order_date).toFormat("yyyy-MM-dd"),
            students:
              product.package_name === "trial"
                ? newData.updatedStudents
                    .filter((s) => s.istrial)
                    .map((student) => ({
                      student_id: student.student_id,
                      is_new: student.is_new,
                    }))
                : newData.updatedStudents.map((student) => ({
                    student_id: student.student_id,
                    is_new: student.is_new,
                  })),
            invoice_id: null,
          };

          await AddOrder(updatedData);
        }
      }
    } catch (error) {
      console.error(error);
    } finally {
      reloadDataMaster();
    }
  };

  const onSubmit = async (newData) => {
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const newStudents = await submitNewStudent();
      const allStudents = [...selectedStudents, ...newStudents];

      // Buat updated students dengan student_id baru:
      const updatedStudents = newData.students.map((x) => {
        const found = allStudents.find(
          (s) =>
            s.fullname === x.fullname ||
            s.label === x.fullname ||
            s.student_id === x.student_id ||
            s.value === x.student_id,
        );
        const studentId = found?.student_id || found?.value || x.student_id;
        const student = {
          ...x,
          student_id: studentId,
        };
        const shouldForceExtend =
          isExistingStudent(x) ||
          found?.is_new === false ||
          x.reg_stat === "extend";
        const regStat = getRegistrationStatus(student, shouldForceExtend);

        return {
          ...student,
          reg_stat: regStat,
          is_new: getIsNewRegistration(
            { ...student, reg_stat: regStat },
            shouldForceExtend,
          ),
        };
      });

      setSelectedStudents(allStudents); // update state global

      await createOrders({ ...newData, updatedStudents });
    } catch (err) {
      console.error("Gagal membuat order:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // #endregion submit form

  // #region Handle Product
  const handleProductSelectionChange = (option) => {
    const currentProductId = option.product_id;
    const isSelected = selectedProduct.some(
      (p) => p.product_id === currentProductId,
    );
    if (isSelected) {
      setSelectedProduct(
        selectedProduct.filter((p) => p.product_id !== currentProductId),
      );
    } else {
      setSelectedProduct([
        ...selectedProduct,
        {
          product_id: currentProductId,
          name: option.name,
          price: option.price,
          sellprice: option.sellprice,
          meetings: option.meetings,
          package: option.package,
          package_name: option.package_name,
          qty: 0,
        },
      ]);
    }
  };

  const handleProductDisable = (package_name) => {
    var jumlahSiswa = formList.length;
    if (jumlahSiswa === 1)
      switch (package_name) {
        case "trial":
          return false;
        case "Privat 1":
          return false;
        case "Hydrotherapy":
          return false;
        case "Baby Swim & Spa":
          return false;
        default:
          return true;
      }
    else if (jumlahSiswa === 2) {
      switch (package_name) {
        case "trial":
          return false;
        case "Privat 2":
          return false;
        default:
          return true;
      }
    } else if (jumlahSiswa >= 3 && jumlahSiswa <= 5) {
      switch (package_name) {
        case "trial":
          return false;
        case "Group":
          return false;
        default:
          return true;
      }
    } else return true;
  };

  // #endregion Handle Product

  const handleQtyChange = (productId, rawValue) => {
    setSelectedProduct((prevSelected) =>
      prevSelected.map((p) =>
        p.product_id === productId
          ? { ...p, qty: parseInt(rawValue, 10) || 0 }
          : p,
      ),
    );
  };

  // useEffect to manage the trial product in selectedProduct based on formList
  // Untuk update trial product di selectedProduct
  useEffect(() => {
    const trialStudentCount = formList.filter(
      (student) => student.istrial,
    ).length;
    const trialProductDefinition = product.find(
      (p) => p.package_name && p.package_name.toLowerCase() === "trial",
    );

    if (!trialProductDefinition) return;

    setSelectedProduct((prevSelectedProducts) => {
      const currentTrialProductInSelection = prevSelectedProducts.find(
        (p) => p.product_id === trialProductDefinition.product_id,
      );
      const otherSelectedProducts = prevSelectedProducts.filter(
        (p) => p.product_id !== trialProductDefinition.product_id,
      );

      if (trialStudentCount > 0) {
        const newTrialProductEntry = {
          product_id: trialProductDefinition.product_id,
          name: trialProductDefinition.name,
          price: trialProductDefinition.price,
          sellprice: trialProductDefinition.sellprice,
          qty: trialStudentCount,
          meetings: trialProductDefinition.meetings,
          package: trialProductDefinition.package,
          package_name: trialProductDefinition.package_name,
        };

        if (
          currentTrialProductInSelection &&
          currentTrialProductInSelection.qty === trialStudentCount
        ) {
          return prevSelectedProducts;
        }
        return [...otherSelectedProducts, newTrialProductEntry];
      } else {
        if (currentTrialProductInSelection) {
          return otherSelectedProducts;
        }
        return prevSelectedProducts;
      }
    });
  }, [formList, product, setSelectedProduct]);

  // tarik data khusus Siswa
  // #region
  const handleStudentChange = (selectedOptions) => {
    if (selectedOptions.length <= maxStudents) {
      setSelectedOldStudents(selectedOptions);
    } else {
      showToast(
        "Limit Exceeded",
        `You can only select up to ${maxStudents} students.`,
        "warning",
      );
    }
  };

  const loadOptions = async (inputValue, callback) => {
    try {
      const response = await searchSiswa({ search: inputValue });
      const students = response.data.results.map((student) => ({
        value: student.student_id,
        label: student.fullname,
        parent: student.parent,
        phone: student.phone,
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
        page: 1,
        page_size: 10,
      });
      const students = response.data.results.map((student) => ({
        value: student.student_id,
        label: student.fullname,
        parent: student.parent,
        phone: student.phone,
      }));
      setDefaultStudentOptions(students);
    } catch (error) {
      setStudentLoadingError(error);
      showToast("Error", "Failed to load default students.", "error");
    }
  };

  const addOldStudent = () => {
    selectedOldStudents.length > 0 &&
      setSelectedStudents((prev) => [
        ...prev,
        ...selectedOldStudents.map((student) => ({
          student_id: student.value,
          fullname: student.label,
          is_new: false,
        })),
      ]);

    const parsedRows = selectedOldStudents.map((row) => {
      append({
        student_id: row.value,
        fullname: row.label,
        parent: row.parent,
        phone: row.phone,
        reg_stat: "extend",
      });

      return {
        student_id: row.value,
        fullname: row.label,
        parent: row.parent,
        phone: row.phone,
        reg_stat: "extend",
      };
    });

    // 🟢 GABUNGKAN form list lama dengan baru
    setFormList((prev) => [...prev, ...parsedRows]);
    setSelectedOldStudents([]);
  };

  useEffect(() => {
    StudentDefaultOptions();
  }, []);

  // #endregion

  const handleRegStatChange = (fullname, kolom, value) => {
    const currentStudent = formList.find((p) => p.fullname === fullname);
    const safeValue =
      kolom === "reg_stat" && isExistingStudent(currentStudent)
        ? "extend"
        : value;

    // Update local formList state
    setFormList((prevSelected) =>
      prevSelected.map((p) =>
        p.fullname === fullname
          ? {
              ...p,
              [kolom]: safeValue,
              // If 'istrial' is being set to true, other products might need adjustment (e.g. if trial is exclusive)
              // For now, this just updates the specific field. The useEffect above handles trial product.
            }
          : p,
      ),
    );

    // Update react-hook-form's state
    const studentIndexInRHF = fields.findIndex(
      (field) => field.fullname === fullname,
    );
    if (studentIndexInRHF !== -1) {
      const fieldNameInRHF = `students[${studentIndexInRHF}].${kolom}`;
      setValue(fieldNameInRHF, safeValue, {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
  };

  return (
    <>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
      >
        {/* {loadingError && (
          <p className="error-message">{loadingError.message}</p>
        )} */}
        <Card
          subtitle={
            <div className="flex flex-col">
              <span>
                Pelatih : <b>{inputValue.trainer.fullname}</b>
              </span>
              <span>
                Kolam : <b>{inputValue.pool.label}</b>
              </span>
              <span>
                Hari : <b>{inputValue.day}</b>
              </span>
              <span>
                Jam : <b>{inputValue.time}</b>
              </span>
            </div>
          }
          headerslot={
            <div className="flex flex-row gap-5 items-start">
              <div className="grid grid-cols-[auto_minmax(0,400px)] gap-4 items-center border border-blue-400 p-4 rounded">
                <label>Siswa Baru</label>
                <Button
                  text="Siswa"
                  icon="heroicons-outline:plus"
                  className="btn-dark w-full max-w-[100px]"
                  onClick={() => handlePaste()}
                  disabled={isLoadingCheckDuplicate}
                />

                <div className="col-span-2 border-t border-gray-300 my-1"></div>
                <label>Siswa Lama</label>
                <div className="flex gap-3">
                  <AsyncSelect
                    name="students"
                    label="Siswa"
                    placeholder="Pilih Siswa"
                    isMulti
                    defaultOptions={defaultStudentOptions}
                    loadOptions={loadOptions}
                    value={selectedOldStudents}
                    onChange={handleStudentChange}
                    isOptionDisabled={() =>
                      selectedOldStudents.length >= maxStudents
                    }
                    className="grow"
                  />
                  {selectedOldStudents.length >= 1 &&
                  selectedOldStudents.length <= 5 ? (
                    <Button
                      icon="heroicons-outline:plus"
                      className="btn-dark w-full max-w-[50px] h-full max-h-[40px]"
                      onClick={() => addOldStudent()}
                      disabled={isLoadingCheckDuplicate}
                    />
                  ) : null}
                </div>
                {studentLoadingError && (
                  <p className="error-message">{studentLoadingError.message}</p>
                )}
                {errors.students && (
                  <p className="error-message">{errors.students.message}</p>
                )}
              </div>
            </div>
          }
        >
          <div className="flex flex-col gap-4">
            <Card
              bodyClass="p-3 flex flex-col gap-4"
              className="border-dashed border-2 border-gray-300"
            >
              <div className="flex flex-row items-center">
                <label className="form-label basis-1/5" htmlFor="order_date">
                  Tanggal Order
                </label>
                <Controller
                  name="order_date"
                  control={control}
                  defaultValue={null}
                  render={({ field }) => (
                    <Flatpickr
                      {...field}
                      options={{
                        disableMobile: true,
                        allowInput: true,
                        altInput: true,
                        altFormat: "d F Y",
                      }}
                      className="form-control py-2 bg-white basis-1/4"
                      onChange={(date) => field.onChange(date[0])}
                    />
                  )}
                />
              </div>
              {errors.order_date && <p className="text-danger-500">{errors.order_date.message}</p>}
              <p>Order ini akan dicatat sebagai lunas.</p>
            </Card>
            <div className="grid grid-cols-[auto_auto] gap-5 mb-5">
              {/* Product Section */}
              {product && product.length !== 0 && (
                // <ProductSection
                //   product={product}
                //   handleProductDisable={handleProductDisable}
                //   selectedProduct={selectedProduct}
                //   handleQtyChange={handleQtyChange}
                //   handleProductSelectionChange={handleProductSelectionChange}
                //   control={control}
                //   register={register}
                // />
                <div className="flex flex-col">
                  {/* Header for Product Section */}
                  <div className="grid grid-cols-[1fr_100px] gap-5">
                    <label className="form-label" htmlFor="product">
                      Product
                    </label>
                    <label className="form-label" htmlFor="jumlah">
                      Jumlah Paket
                    </label>
                  </div>
                  {/* Product Rows */}
                  <div className="grid grid-cols-[1fr_100px] gap-3 mb-5 items-center">
                    {product.map((option, i) => {
                      const isDisabled = handleProductDisable(
                        option.package_name,
                      );
                      //  ||
                      // option.package_name.toLowerCase() === "trial";

                      if (isDisabled) return null;
                      return (
                        <React.Fragment
                          key={`product-item-${option.product_id}`}
                        >
                          <Checkbox
                            name="product"
                            label={`${option.name.toLowerCase()} - Rp. ${new Intl.NumberFormat(
                              "id-ID",
                            ).format(option.sellprice)}`}
                            value={selectedProduct.some(
                              (p) => p.product_id === option.product_id,
                            )}
                            onChange={() => {
                              // This onChange is for non-trial products.
                              // Trial product selection is handled automatically by istrial checkboxes.
                              if (
                                option.package_name.toLowerCase() !== "trial"
                              ) {
                                if (
                                  selectedProduct.some(
                                    (p) => p.product_id === option.product_id,
                                  )
                                )
                                  handleQtyChange(option.product_id, 0);
                              }
                              handleProductSelectionChange(option);
                            }}
                            disabled={
                              handleProductDisable(option.package_name) ||
                              option.package_name.toLowerCase() === "trial"
                            }
                          />
                          <Textinput
                            isMask
                            type="text"
                            id={`qty${i}`}
                            register={register}
                            placeholder="0"
                            className="text-right"
                            options={{ numeral: true, blocks: [1] }}
                            value={
                              selectedProduct
                                .find((p) => p.product_id === option.product_id)
                                ?.qty?.toString() || "0"
                            }
                            defaultValue={1}
                            disabled={
                              !selectedProduct.some(
                                (p) => p.product_id === option.product_id,
                              )
                              // || option.package_name.toLowerCase() === "trial" // Also disable qty input for trial product
                            }
                            onChange={(e) => {
                              let raw = e.target.rawValue || "0";
                              let val = parseInt(raw, 10);

                              // Batas nilai min dan max
                              const min = 1;
                              const max = 10; //formList.length;

                              // Koreksi nilai agar sesuai dengan batasan
                              if (val < min) val = min;
                              if (val > max) val = max;

                              handleQtyChange(
                                option.product_id,
                                val.toString(),
                              );
                            }}
                          />
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              )}
              {/* Siswa Section */}
              {fields && fields.length !== 0 && (
                // <StudentSection
                //   isLoadingCheckDuplicate={isLoadingCheckDuplicate}
                //   fields={fields}
                //   control={control}
                //   register={register}
                //   allStatus={allStatus}
                //   handleRegStatChange={handleRegStatChange}
                //   formList={formList}
                //   remove={remove}
                //   setFormList={setFormList}
                //   setSelectedProduct={setSelectedProduct}
                //   forceUpdate={forceUpdate}
                // />
                <div className="flex flex-col space-y-2">
                  {/* Header */}
                  <div className="grid grid-cols-[2fr_1fr_auto_auto] gap-5 items-center">
                    <span>Nama Siswa</span>
                    <span>Registrasi</span>
                    <span className="text-center">Trial</span>
                    <span>Delete</span>
                  </div>

                  {isLoadingCheckDuplicate ? (
                    <Loading>
                      <div>Sedang Memeriksa Data Siswa</div>
                    </Loading>
                  ) : (
                    <>
                      {/* Rows */}
                      {fields.map((item, index) => (
                        <div
                          key={index}
                          className="grid grid-cols-[2fr_1fr_auto_auto] gap-5 items-center"
                        >
                          <Textinput
                            type="text"
                            id={`name3${index}`}
                            placeholder="Nama Siswa"
                            register={register}
                            name={`students[${index}].fullname`}
                            disabled={item.student_id !== ""}
                          />

                          <Select
                            key={item.value}
                            className="react-select"
                            // classNamePrefix="select"
                            defaultValue={item.reg_stat}
                            disabled={item.student_id !== ""}
                            name={`students[${index}].reg_stat`}
                            register={register}
                            options={allStatus}
                            onChange={(
                              selectedOption, // react-select passes the selected option object
                            ) =>
                              handleRegStatChange(
                                item.fullname,
                                "reg_stat",
                                selectedOption.target.value, // Get value from the selected option
                              )
                            }
                            id="hh"
                          />
                          <Checkbox
                            value={
                              formList.find((x) => x.fullname === item.fullname)
                                ?.istrial
                            }
                            activeClass="ring-primary-500 bg-primary-500"
                            onChange={(e) =>
                              handleRegStatChange(
                                item.fullname,
                                "istrial",
                                e.target.checked,
                              )
                            }
                            className="mx-auto"
                          />

                          <button
                            onClick={() => {
                              const studentToRemoveFullname =
                                fields[index].fullname;
                              remove(index);
                              setFormList((currentList) =>
                                currentList.filter(
                                  (s) => s.fullname !== studentToRemoveFullname,
                                ),
                              );
                              setSelectedProduct([]);
                              forceUpdate();
                            }}
                            type="button"
                            className="inline-flex items-center justify-center h-10 w-10 bg-danger-500 text-lg border rounded border-danger-500 text-white"
                          >
                            <Icons icon="heroicons-outline:trash" />
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </Card>
        <div className="ltr:text-right rtl:text-left space-x-3">
          <div className="btn-group">
            <Button
              type="submit"
              className="btn btn-dark"
              isLoading={isSubmitting}
              disabled={selectedProduct.length === 0 || isSubmitting}
            >
              Buat Order
            </Button>
          </div>
        </div>
      </form>
    </>
  );
};

function ProductSection({
  product,
  handleProductDisable,
  selectedProduct,
  handleQtyChange,
  handleProductSelectionChange,
  control,
  register,
}) {
  return (
    <div className="flex flex-col">
      {/* Header for Product Section */}
      <div className="grid grid-cols-[1fr_100px] gap-5">
        <label className="form-label" htmlFor="product">
          Product
        </label>
        <label className="form-label" htmlFor="jumlah">
          Jumlah Paket
        </label>
      </div>
      {/* Product Rows */}
      <div className="grid grid-cols-[1fr_100px] gap-3 mb-5 items-center">
        {product.map((option, i) => {
          const isDisabled = handleProductDisable(option.package_name);
          //  ||
          // option.package_name.toLowerCase() === "trial";

          if (isDisabled) return null;
          return (
            <React.Fragment key={`product-item-${option.product_id}-${idx}`}>
              <Checkbox
                name="product"
                label={`${option.name.toLowerCase()} - Rp. ${new Intl.NumberFormat(
                  "id-ID",
                ).format(option.sellprice)}`}
                value={selectedProduct.some(
                  (p) => p.product_id === option.product_id,
                )}
                onChange={() => {
                  // This onChange is for non-trial products.
                  // Trial product selection is handled automatically by istrial checkboxes.
                  if (option.package_name.toLowerCase() !== "trial") {
                    if (
                      selectedProduct.some(
                        (p) => p.product_id === option.product_id,
                      )
                    )
                      handleQtyChange(option.product_id, 0);
                  }
                  handleProductSelectionChange(option);
                }}
                disabled={
                  handleProductDisable(option.package_name) ||
                  option.package_name.toLowerCase() === "trial"
                }
              />
              <Textinput
                isMask
                type="text"
                id={`qty${i}`}
                register={register}
                placeholder="0"
                className="text-right"
                options={{ numeral: true, blocks: [1] }}
                value={
                  selectedProduct
                    .find((p) => p.product_id === option.product_id)
                    ?.qty?.toString() || "0"
                }
                defaultValue={1}
                disabled={
                  !selectedProduct.some(
                    (p) => p.product_id === option.product_id,
                  )
                  // || option.package_name.toLowerCase() === "trial" // Also disable qty input for trial product
                }
                onChange={(e) => {
                  let raw = e.target.rawValue || "0";
                  let val = parseInt(raw, 10);

                  // Batas nilai min dan max
                  const min = 1;
                  const max = 10; //formList.length;

                  // Koreksi nilai agar sesuai dengan batasan
                  if (val < min) val = min;
                  if (val > max) val = max;

                  handleQtyChange(option.product_id, val.toString());
                }}
              />
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

function StudentSection({
  isLoadingCheckDuplicate,
  fields,
  control,
  register,
  allStatus,
  handleRegStatChange,
  formList,
  remove,
  setFormList,
  setSelectedProduct,
  forceUpdate,
}) {
  return (
    <div className="flex flex-col space-y-2">
      {/* Header */}
      <div className="grid grid-cols-[2fr_1fr_auto_auto] gap-5 items-center">
        <span>Nama Siswa</span>
        <span>Registrasi</span>
        <span className="text-center">Trial</span>
        <span>Delete</span>
      </div>

      {isLoadingCheckDuplicate ? (
        <Loading>
          <div>Sedang Memeriksa Data Siswa</div>
        </Loading>
      ) : (
        <>
          {/* Rows */}
          {fields.map((item, index) => (
            <div
              key={index}
              className="grid grid-cols-[2fr_1fr_auto_auto] gap-5 items-center"
            >
              <Textinput
                type="text"
                id={`name3${index}`}
                placeholder="Nama Siswa"
                register={register}
                name={`students[${index}].fullname`}
                disabled={item.student_id !== ""}
              />

              <Select
                key={item.value}
                className="react-select"
                // classNamePrefix="select"
                defaultValue={item.reg_stat}
                disabled={item.student_id !== ""}
                name={`students[${index}].reg_stat`}
                register={register}
                options={allStatus}
                onChange={(
                  selectedOption, // react-select passes the selected option object
                ) =>
                  handleRegStatChange(
                    item.fullname,
                    "reg_stat",
                    selectedOption.target.value, // Get value from the selected option
                  )
                }
                id="hh"
              />
              <Checkbox
                value={
                  formList.find((x) => x.fullname === item.fullname)?.istrial
                }
                activeClass="ring-primary-500 bg-primary-500"
                onChange={(e) =>
                  handleRegStatChange(
                    item.fullname,
                    "istrial",
                    e.target.checked,
                  )
                }
                className="mx-auto"
              />

              <button
                onClick={() => {
                  const studentToRemoveFullname = fields[index].fullname;
                  remove(index);
                  setFormList((currentList) =>
                    currentList.filter(
                      (s) => s.fullname !== studentToRemoveFullname,
                    ),
                  );
                  setSelectedProduct([]);
                  forceUpdate();
                }}
                type="button"
                className="inline-flex items-center justify-center h-10 w-10 bg-danger-500 text-lg border rounded border-danger-500 text-white"
              >
                <Icons icon="heroicons-outline:trash" />
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export default AddJadwal;

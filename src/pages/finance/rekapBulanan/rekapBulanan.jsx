import { useFeatureActions } from "@/utils/useFeatureActions";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Card from "@/components/ui/Card";
import Table from "@/components/globals/table/table";
import { getTrainerAll } from "@/axios/masterdata/trainer";
import TableAction from "@/components/globals/table/tableAction";
import { getPeriodisasiAll } from "@/axios/referensi/periodisasi";
import Select from "@/components/ui/Select";
import {
  BayarPelatihByTrainer,
  ExportRekapBulanan,
  getRekapByTrainer,
} from "@/axios/rekap/bulanan";
import Swal from "sweetalert2";
import { showToast } from "@/utils/showToast";
import { getOrderById } from "@/axios/masterdata/order";
import SkeletionTable from "@/components/skeleton/Table";
import { Icon } from "@iconify/react";
import Tooltip from "@/components/ui/Tooltip";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import DetailOrder from "@/pages/order/active/detail";
import { DateTime } from "luxon";
import EditModal from "@/pages/order/active/editModal";
import { toProperCase } from "@/utils";
import { useQuery } from "@tanstack/react-query";
import Badge from "@/components/ui/Badge";
import { Tab } from "@headlessui/react";
import FilterSidebar from "@/components/ui/FilterSidebar";

const parseMutasiStatus = (value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "ya", "yes", "mutasi"].includes(normalized)) return true;
    if (["false", "0", "tidak", "no", "reguler"].includes(normalized))
      return false;
  }
  return false;
};

const parsePaidStatus = (value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return ["true", "1", "ya", "yes", "paid", "sudah_dibayar"].includes(
      normalized,
    );
  }
  return false;
};

const parseMeetingDate = (value) => {
  if (!value) return DateTime.invalid("Tanggal pertemuan kosong");
  const displayDate = DateTime.fromFormat(String(value), "dd/MM/yyyy");
  if (displayDate.isValid) return displayDate.startOf("day");
  return DateTime.fromISO(String(value)).startOf("day");
};

const normalizePaymentStatus = (item) => {
  const normalizedItem = { ...item };
  for (let index = 1; index <= 8; index++) {
    normalizedItem[`p${index}_paid`] = parsePaidStatus(
      item[`p${index}_paid`],
    );
  }
  return normalizedItem;
};

const normalizeMutasiDirection = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const getMutationIdentity = (item) => {
  const studentIdentity =
    item.student_id ??
    item.student_detail_id ??
    item.student_fullname ??
    item.student_name ??
    "unknown-student";
  return `${item.order_id ?? "unknown-order"}::${String(studentIdentity).trim().toLowerCase()}`;
};

const markPaidOrderDetails = (item, paidOrderDetailIds) => {
  if (!paidOrderDetailIds?.length) return item;
  const paidIds = new Set(paidOrderDetailIds.map(String));
  const updatedItem = { ...item };

  for (let index = 1; index <= 8; index++) {
    const detailKey = `p${index}_order_detail_id`;
    if (
      updatedItem[detailKey] !== null &&
      updatedItem[detailKey] !== undefined &&
      paidIds.has(String(updatedItem[detailKey]))
    ) {
      updatedItem[`p${index}_paid`] = true;
    }
  }
  return updatedItem;
};

const reconcileMutationRows = (
  serverResults,
  previousResults,
  paidOrderDetailIds,
) => {
  const previousMutationRows = previousResults.filter((item) =>
    parseMutasiStatus(item.is_mutasi),
  );
  if (previousMutationRows.length === 0) return serverResults;

  const reconciledResults = [...serverResults];
  const usedServerIndexes = new Set();

  previousMutationRows.forEach((previousRow) => {
    const identity = getMutationIdentity(previousRow);
    const previousDirection = normalizeMutasiDirection(
      previousRow.mutasi_direction,
    );
    let matchingIndex = reconciledResults.findIndex(
      (serverRow, index) =>
        !usedServerIndexes.has(index) &&
        getMutationIdentity(serverRow) === identity &&
        parseMutasiStatus(serverRow.is_mutasi) &&
        normalizeMutasiDirection(serverRow.mutasi_direction) ===
          previousDirection,
    );
    if (matchingIndex === -1) {
      matchingIndex = reconciledResults.findIndex(
        (serverRow, index) =>
          !usedServerIndexes.has(index) &&
          getMutationIdentity(serverRow) === identity,
      );
    }
    const previousWithPayment = markPaidOrderDetails(
      previousRow,
      paidOrderDetailIds,
    );

    if (matchingIndex === -1) {
      // Beberapa respons report menghilangkan baris mutasi setelah lunas.
      // Pertahankan snapshot agar histori siswa tidak lenyap dari tab mutasi.
      reconciledResults.push(previousWithPayment);
      return;
    }

    usedServerIndexes.add(matchingIndex);
    const serverRow = reconciledResults[matchingIndex];
    reconciledResults[matchingIndex] = markPaidOrderDetails(
      {
        ...previousWithPayment,
        ...serverRow,
        // Metadata mutasi tidak boleh hilang hanya karena status pembayaran berubah.
        is_mutasi: previousRow.is_mutasi,
        mutasi_direction:
          normalizeMutasiDirection(serverRow.mutasi_direction) ||
          previousDirection,
        mutasi_badge_label:
          serverRow.mutasi_badge_label || previousRow.mutasi_badge_label,
      },
      paidOrderDetailIds,
    );
  });

  return reconciledResults;
};

const EMPTY_PERIOD_SUMMARY = {
  prevCount: 0,
  prevPrice: 0,
  currCountPaid: 0,
  currPricePaid: 0,
  currCountUnpaid: 0,
  currPriceUnpaid: 0,
  nextCount: 0,
  nextPrice: 0,
};

const parseHonorValue = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value !== "string") return 0;
  const directNumber = Number(value);
  if (Number.isFinite(directNumber)) return directNumber;
  const normalizedNumber = Number(value.replace(/[^\d-]/g, ""));
  return Number.isFinite(normalizedNumber) ? normalizedNumber : 0;
};

const RekapBulanan = () => {
  const grants = useFeatureActions("order");
  const [isLoading, setIsLoading] = useState(false);
  const [listData, setListData] = useState({ results: [] });
  const [listDataBase, setListDataBase] = useState({ results: [] });
  const [listDataMutasiIn, setListDataMutasiIn] = useState({ results: [] });
  const [listDataMutasiOut, setListDataMutasiOut] = useState({ results: [] });
  const [searchQuery, setSearchQuery] = useState("");
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [isEdited, setisEdited] = useState(false);
  const [modalData, setModalData] = useState(null);
  const [isDownload, setIsDownload] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [paymentLoadingKey, setPaymentLoadingKey] = useState(null);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [unpaidList, setUnpaidList] = useState([]);
  const [selectedTrainer, setSelectedTrainer] = useState(null);
  const [selectedPeriode, setSelectedPeriode] = useState(null);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const mutationRowsCacheRef = useRef(new Map());
  const [summary, setSummary] = useState(EMPTY_PERIOD_SUMMARY);

  const actions = [
    {
      name: "Bayar",
      icon: (row) =>
        paymentLoadingKey === `order:${row.row.original.order_id}`
          ? "heroicons-outline:arrow-path"
          : "heroicons-outline:banknotes",
      onClick: (row) => handleBayarPerOrder(row.row.original),
      disabled: (row) =>
        paymentLoadingKey === `order:${row.row.original.order_id}` ||
        Boolean(editingOrderId),
      isLoading: (row) =>
        paymentLoadingKey === `order:${row.row.original.order_id}`,
      className:
        "bg-warning-500 text-warning-500 bg-opacity-30 hover:bg-opacity-100 hover:text-white",
    },
    {
      name: "Edit",
      icon: editingOrderId
        ? "heroicons-outline:arrow-path"
        : "heroicons-outline:pencil-square",
      onClick: (row) => handleEdit(row.row.original),
      disabled: Boolean(editingOrderId),
      isLoading: (row) => editingOrderId === row.row.original.order_id,
    },
    {
      name: "Detail",
      icon: "heroicons-outline:eye",
      onClick: (row) => handleDetail(row.row.original),
      disabled: Boolean(editingOrderId),
      // navigate("detailorderpelatih", { state: { data: row.row.original } }),
      className:
        "bg-success-500 text-success-500 bg-opacity-30 hover:bg-opacity-100 hover:text-white",
    },
  ];

  const trainerQuery = useQuery({
    queryKey: ["rekap", "trainers", { searchQuery }],
    queryFn: async () => {
      const params = { page: 1, page_size: 100, search: searchQuery };
      const res = await getTrainerAll(params);
      return res.data.results;
    },
    staleTime: 5 * 60 * 1000,
  });

  const periodeQuery = useQuery({
    queryKey: ["rekap", "periodisasi"],
    queryFn: async () => {
      const res = await getPeriodisasiAll({
        before_current: 3,
        page_size: 6,
      });
      return res.data.results;
    },
    staleTime: 5 * 60 * 1000,
  });

  const listTrainer = trainerQuery.data ?? [];
  const listPeriode = useMemo(
    () =>
      (periodeQuery.data ?? []).sort(
        (a, b) => new Date(b.start_date) - new Date(a.start_date),
      ),
    [periodeQuery.data],
  );

  const filtersLoading = trainerQuery.isLoading || periodeQuery.isLoading;

  useEffect(() => {
    if (!selectedTrainer && listTrainer.length > 0) {
      const defaultTrainer = listTrainer[0];
      setSelectedTrainer(defaultTrainer);
    }
  }, [listTrainer, selectedTrainer]);

  useEffect(() => {
    if (!selectedPeriode && listPeriode.length > 0) {
      const defaultPeriode = listPeriode[0];
      setSelectedPeriode(defaultPeriode);
    }
  }, [listPeriode, selectedPeriode]);

  const fetchRekapData = async ({
    preserveMutationRows = false,
    paidOrderDetailIds = [],
  } = {}) => {
    try {
      setIsLoading(true);
      setSummary({ ...EMPTY_PERIOD_SUMMARY });

      if (!selectedPeriode || !selectedTrainer) {
        return;
      }
      const response = await getRekapByTrainer(
        selectedPeriode.name,
        selectedTrainer.trainer_id,
      );
      const baseData = response?.data ?? { results: [] };
      const serverResults = (baseData.results ?? []).map((item) =>
        markPaidOrderDetails(
          {
            ...normalizePaymentStatus(item),
            mutasi_direction: normalizeMutasiDirection(
              item.mutasi_direction,
            ),
          },
          paidOrderDetailIds,
        ),
      );
      const mutationCacheKey = `${selectedPeriode.name}::${selectedTrainer.trainer_id}`;
      const cachedMutationRows =
        mutationRowsCacheRef.current.get(mutationCacheKey) ?? [];
      const previousMutationRows = preserveMutationRows
        ? [...listDataBase.results, ...cachedMutationRows]
        : cachedMutationRows;
      const uniquePreviousRows = Array.from(
        new Map(
          previousMutationRows.map((item) => [
            `${getMutationIdentity(item)}::${normalizeMutasiDirection(item.mutasi_direction)}`,
            item,
          ]),
        ).values(),
      );
      const results = reconcileMutationRows(
        serverResults,
        uniquePreviousRows,
        paidOrderDetailIds,
      );
      mutationRowsCacheRef.current.set(
        mutationCacheKey,
        results.filter((item) => parseMutasiStatus(item.is_mutasi)),
      );
      const normalizedBaseData = { ...baseData, results };

      setListDataBase(normalizedBaseData);
      setListData({
        ...normalizedBaseData,
        results: results.filter((item) => !parseMutasiStatus(item.is_mutasi)),
      });
      setListDataMutasiIn({
        ...normalizedBaseData,
        results: results.filter(
          (item) =>
            parseMutasiStatus(item.is_mutasi) &&
            item.mutasi_direction === "mutasi_dari",
        ),
      });
      setListDataMutasiOut({
        ...normalizedBaseData,
        results: results.filter(
          (item) =>
            parseMutasiStatus(item.is_mutasi) &&
            item.mutasi_direction === "mutasi_ke",
        ),
      });
    } catch (error) {
      console.error("Error fetching rekap data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedTrainer && selectedPeriode) fetchRekapData();
    // fetchRekapData intentionally follows the selected API filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTrainer, selectedPeriode]);

  const reSummarize = () => {
    try {
      if (!selectedPeriode) return;

      const periodeStart = DateTime.fromFormat(
        selectedPeriode.start_date,
        "yyyy-MM-dd",
      ).startOf("day");
      const periodeEnd = DateTime.fromFormat(
        selectedPeriode.end_date,
        "yyyy-MM-dd",
      ).startOf("day");
      const nextSummary = { ...EMPTY_PERIOD_SUMMARY };
      const processedOrderDetailIds = new Set();
      const unpaidOrderIds = [];

      listDataBase.results.forEach((item) => {
        for (let index = 1; index <= 8; index++) {
          const dateKey = `p${index}`;
          const paidKey = `p${index}_paid`;
          const detailKey = `p${index}_order_detail_id`;
          const orderDetailId = item[detailKey];
          const meetingDate = parseMeetingDate(item[dateKey]);
          if (!orderDetailId || !meetingDate.isValid) continue;

          const uniqueId = String(orderDetailId);
          if (processedOrderDetailIds.has(uniqueId)) continue;
          processedOrderDetailIds.add(uniqueId);

          const isPaid = parsePaidStatus(item[paidKey]);
          const honor = parseHonorValue(item.honor_perpertemuan);
          let periodPrefix = "curr";
          if (meetingDate < periodeStart) periodPrefix = "prev";
          if (meetingDate > periodeEnd) periodPrefix = "next";
          // Empat badge mengikuti arti UI yang sudah ada:
          // - sebelumnya: pertemuan lama yang sudah dibayar
          // - selanjutnya: pertemuan masa depan yang belum dibayar
          if (periodPrefix === "prev" && isPaid) {
            nextSummary.prevCount += 1;
            nextSummary.prevPrice += honor;
          }
          if (periodPrefix === "curr" && isPaid) {
            nextSummary.currCountPaid += 1;
            nextSummary.currPricePaid += honor;
          }
          if (periodPrefix === "curr" && !isPaid) {
            nextSummary.currCountUnpaid += 1;
            nextSummary.currPriceUnpaid += honor;
          }
          if (periodPrefix === "next" && !isPaid) {
            nextSummary.nextCount += 1;
            nextSummary.nextPrice += honor;
          }
          if (!isPaid && meetingDate <= periodeEnd) {
            unpaidOrderIds.push(orderDetailId);
          }
        }
      });

      setSummary(nextSummary);
      setUnpaidList(unpaidOrderIds);
    } catch (error) {
      console.error("Error fetching rekap data:", error);
    }
  };

  useEffect(() => {
    reSummarize();
  }, [listDataBase, selectedPeriode]);

  useEffect(() => {
    if (!editModalVisible && isEdited) {
      fetchRekapData();
      setisEdited(!isEdited);
    }
  }, [editModalVisible]);

  const handleDetail = (e) => {
    setDetailModalVisible(true); // Open the modal
    setModalData(e); // Pass data to the modal
  };

  const handleEdit = async (e) => {
    try {
      setEditingOrderId(e.order_id);
      const res = await getOrderById(e.order_id);
      if (!res?.data?.results) throw new Error("Detail order tidak ditemukan.");
      setEditModalVisible(true); // Open the modal
      setModalData(res.data.results); // Pass data to the modal
    } catch (error) {
      console.error("Error loading order:", error);
      await showToast({
        icon: "error",
        title: "Order gagal dimuat",
        text: error?.response?.data?.message || error?.message || "Silakan coba kembali.",
      });
    } finally {
      setEditingOrderId(null);
    }
  };

  const updatedListData = (newData) => {
    setListData((prevListData) => {
      if (!Array.isArray(prevListData.results)) {
        console.error("results is not an array");
        return prevListData;
      }

      const updatedResults = prevListData.results.map((order) => {
        const updatedOrder = { ...order };
        for (let i = 1; i <= 8; i++) {
          const detailKey = `p${i}_order_detail_id`;
          const paidKey = `p${i}_paid`;
          if (order[detailKey] === newData.order_detail_id) {
            updatedOrder[paidKey] = true;
            break; // Exit loop once a match is found
          }
        }
        return updatedOrder;
      });

      return { ...prevListData, results: updatedResults };
    });
  };

  const COLUMNS = [
    // {
    //   Header: "Order ID",
    //   accessor: "order_id",
    //   Cell: ({ cell }) => <span>{cell?.value}</span>,
    // },
    {
      Header: "Siswa",
      accessor: "student_fullname",
      sticky: "left",
      Cell: ({ row, cell }) => (
        <StudentCell
          name={cell?.value}
          isMutasi={row.original.is_mutasi}
          mutasiBadgeLabel={row.original.mutasi_badge_label}
          mutasiDirection={row.original.mutasi_direction}
        />
      ),
    },
    {
      Header: "Produk",
      accessor: "product",
      Cell: ({ cell }) => <span>{cell?.value}</span>,
    },
    {
      Header: "Tanggal Order",
      accessor: "tgl_transaksi",
      // Cell: ({ cell }) => <span>{cell?.value}</span>,
      Cell: ({ cell }) => (
        <span>{DateTime.fromISO(cell?.value).toFormat("d MMMM yyyy")}</span>
      ),
    },
    // {
    //   Header: "Tanggal Kadaluwarsa",
    //   accessor: "tgl_habis",
    //   // Cell: ({ cell }) => <span>{cell?.value}</span>,
    //   Cell: ({ cell }) => (
    //     <span>
    //       {cell?.value
    //         ? DateTime.fromISO(cell?.value).toFormat("d MMMM yyyy")
    //         : ""}
    //     </span>
    //   ),
    // },
    {
      Header: "Total Honor",
      accessor: "total_honor_perpertemuan",
      Cell: ({ cell }) => <span>{cell?.value.toLocaleString()}</span>,
    },
    {
      Header: "p1",
      accessor: "p1_paid",
      Cell: ({ row }) => {
        const p = row.original.p1;
        const paid = row.original.p1_paid;
        const order_detail_id = row.original.p1_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "p2",
      accessor: "p2",
      Cell: ({ row }) => {
        const p = row.original.p2;
        const paid = row.original.p2_paid;
        const order_detail_id = row.original.p2_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "p3",
      accessor: "p3",
      Cell: ({ row }) => {
        const p = row.original.p3;
        const paid = row.original.p3_paid;
        const order_detail_id = row.original.p3_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "p4",
      accessor: "p4",
      Cell: ({ row }) => {
        const p = row.original.p4;
        const paid = row.original.p4_paid;
        const order_detail_id = row.original.p4_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "p5",
      accessor: "p5",
      Cell: ({ row }) => {
        const p = row.original.p5;
        const paid = row.original.p5_paid;
        const order_detail_id = row.original.p5_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "p6",
      accessor: "p6",
      Cell: ({ row }) => {
        const p = row.original.p6;
        const paid = row.original.p6_paid;
        const order_detail_id = row.original.p6_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "p7",
      accessor: "p7",
      Cell: ({ row }) => {
        const p = row.original.p7;
        const paid = row.original.p7_paid;
        const order_detail_id = row.original.p7_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "p8",
      accessor: "p8",
      Cell: ({ row }) => {
        const p = row.original.p8;
        const paid = row.original.p8_paid;
        const order_detail_id = row.original.p8_order_detail_id;

        return (
          <CellDetail
            tanggal={p}
            status={paid}
            order_detail_id={order_detail_id}
          />
        );
      },
    },
    {
      Header: "Action",
      accessor: "action",
      id: "action",
      sticky: "right",
      Cell: (row) => (
        <div className="flex flex-wrap gap-2 justify-center items-center">
          {actions.filter(({ name }) => name === "Detail" || (name === "Bayar" ? grants.can("pay") : grants.change)).map((action, index) => (
            <TableAction
              key={action.id || index} // 👈 kasih key DI SINI
              action={action}
              row={row}
            />
          ))}
        </div>
      ),
    },
  ];

  const StudentCell = ({
    name,
    isMutasi,
    mutasiBadgeLabel,
    mutasiDirection,
  }) => {
    const displayName = toProperCase(name);
    const mutasi = parseMutasiStatus(isMutasi);
    const badgeLabel =
      typeof mutasiBadgeLabel === "string" ? mutasiBadgeLabel.trim() : "";
    const direction =
      typeof mutasiDirection === "string"
        ? mutasiDirection.trim().toLowerCase()
        : "";
    const hasBadge = mutasi && badgeLabel.length > 0;
    const badgeClass =
      direction === "mutasi_ke"
        ? "bg-sky-100 text-sky-700"
        : "bg-amber-100 text-amber-700";

    return (
      <div className="flex flex-col gap-1">
        <span>{displayName}</span>
        {hasBadge && (
          <div className="flex items-center gap-2 text-[11px] text-amber-600">
            <Badge label={badgeLabel} className={`${badgeClass} text-[10px]`} />
          </div>
        )}
      </div>
    );
  };

  const CellDetail = ({ tanggal, status, order_detail_id }) => {
    let bgColor = "";

    if (!tanggal || !selectedPeriode) {
      return (
        <div className="flex flex-col items-center">
          <span>{tanggal || "-"}</span>
        </div>
      );
    }

    const tanggalValue = DateTime.fromFormat(tanggal, "dd/MM/yyyy");
    const periodeStart = DateTime.fromFormat(
      selectedPeriode.start_date,
      "yyyy-MM-dd",
    );
    const periodeEnd = DateTime.fromFormat(
      selectedPeriode.end_date,
      "yyyy-MM-dd",
    );

    let periode = "next";
    if (tanggalValue < periodeStart) periode = "prev";
    else if (tanggalValue <= periodeEnd && tanggalValue >= periodeStart)
      periode = "curr";
    else if (tanggalValue > periodeEnd) periode = "next";
    else periode = "";

    const currentPeriode = tanggalValue <= periodeEnd;

    // let prevPeriode =
    //   DateTime.fromFormat(tanggal, "dd/MM/yyyy") <=
    //   DateTime.fromFormat(selectedPeriode.start_date, "yyyy-MM-dd")
    //     ? true
    //     : false;

    if (tanggal && status === false) {
      bgColor = currentPeriode ? "bg-red-500" : "bg-yellow-400"; // Blue if p1 has value and p1_paid is false
    }

    return (
      <div className="flex flex-col items-center">
        <span>
          {tanggal
            ? status === true
              ? (() => {
                  switch (periode) {
                    case "curr":
                      return <PaidSign />;
                    case "prev":
                      return <PrevPaidSign />;
                    default:
                      return null;
                  }
                })()
              : (() => {
                  switch (periode) {
                    case "curr":
                      bgColor = "bg-red-500";
                      return (
                        <WillPaid
                          order_detail_id={order_detail_id}
                          current_periode={true}
                        />
                      );
                    case "prev":
                      bgColor = "bg-blue-500";
                      return (
                        <WillPaid
                          order_detail_id={order_detail_id}
                          current_periode={false}
                        />
                      );
                    case "next":
                      return <NextMonth />;
                    default:
                      return null;
                  }
                })()
            : null}
        </span>
        <span className={`px-2 py-1 rounded  ${bgColor} text-black-500`}>
          {tanggal
            ? DateTime.fromFormat(tanggal, "dd/MM/yyyy").toFormat("dd/M")
            : ""}
        </span>
      </div>
    );
  };

  const WillPaid = ({ order_detail_id, current_periode }) => {
    const isThisMeetingLoading =
      paymentLoadingKey === `meeting:${order_detail_id}`;

    return (
      <Tooltip
        placement="top"
        arrow
        content={current_periode ? "Belum dibayar" : "Telat Rekap"}
      >
        <div
          className={`w-full border-b border-b-gray-500 border-opacity-10 py-2 text-sm last:mb-0 cursor-pointer 
            first:rounded-t last:rounded-b flex space-x-2 items-center rtl:space-x-reverse
          `}
          // key={p1_order_detail_id}
        >
          <Icon
            icon={isThisMeetingLoading ? "heroicons-outline:arrow-path" : "heroicons-outline:banknotes"}
            color="green"
            className={`h-6 w-6 ${isThisMeetingLoading ? "animate-spin" : ""}`}
            onClick={grants.can("pay") ? () => handleBayarPerPertemuan(order_detail_id) : undefined}
          />
        </div>
      </Tooltip>
    );
  };

  const PaidSign = () => {
    return (
      <Tooltip placement="top" arrow content={"Dibayar periode sekarang"}>
        <div
          className={`w-full border-b border-b-gray-500 border-opacity-10 py-2 text-sm last:mb-0 cursor-pointer 
            first:rounded-t last:rounded-b flex space-x-2 items-center rtl:space-x-reverse
          `}
          // key={p1_order_detail_id}
        >
          <span className="text-base">
            <Icon
              icon="heroicons-outline:check-badge"
              color="blue"
              className={`h-6 w-6`}
            />
          </span>
        </div>
      </Tooltip>
    );
  };

  const PrevPaidSign = () => {
    return (
      <Tooltip placement="top" arrow content={"Dibayar periode sebelumnya"}>
        <div
          className={`w-full border-b border-b-gray-500 border-opacity-10 py-2 text-sm last:mb-0 cursor-pointer 
            first:rounded-t last:rounded-b flex space-x-2 items-center rtl:space-x-reverse
          `}
          // key={p1_order_detail_id}
        >
          <span className="text-base">
            <Icon
              icon="heroicons-outline:x-mark"
              color="red"
              className={`h-4 w-4`}
            />
          </span>
        </div>
      </Tooltip>
    );
  };

  const NextMonth = () => {
    return (
      <Tooltip placement="top" arrow content={"Rekapan Bulan Depan"}>
        <div
          className={`w-full border-b border-b-gray-500 border-opacity-10 py-2 text-sm last:mb-0 cursor-pointer 
            first:rounded-t last:rounded-b flex space-x-2 items-center rtl:space-x-reverse
          `}
          // key={p1_order_detail_id}
        >
          <span className="text-base">
            <Icon
              icon="heroicons-outline:exclamation-circle"
              color="black"
              className={`h-6 w-6 `}
            />
          </span>
        </div>
      </Tooltip>
    );
  };

  const PeriodSummary = () => {
    return (
      <div className="flex flex-row flex-nowrap overflow-x-auto gap-4 my-10">
        {/* Previous */}
        <div className="flex flex-col gap-2 border border-black-500 rounded px-4 py-4 bg-white">
          <p className="flex justify-center gap-3">
            <span className="text-base">
              <Icon
                icon="heroicons-outline:check-badge"
                color="blue"
                className={`h-6 w-6`}
              />
            </span>
            <span className="font-bold">Periode Sebelumnya</span>
          </p>
          <p>
            <span>Pertemuan : {summary.prevCount}</span>
            <br />
            <span>Honor : Rp. {summary.prevPrice.toLocaleString()}</span>
          </p>
        </div>
        {/* Current Paid */}
        <div className="flex flex-col gap-2 border border-black-500 rounded px-4 py-4 bg-green-300">
          <p className="flex justify-center gap-3">
            <span className="text-base">
              <Icon
                icon="heroicons-outline:banknotes"
                color="Green"
                className={`h-6 w-6`}
              />
            </span>
            <span className="font-bold">
              Periode Sekarang <b>(Paid)</b>
            </span>
          </p>
          <p>
            <span>Pertemuan : {summary.currCountPaid}</span>
            <br />
            <span>Honor : Rp. {summary.currPricePaid.toLocaleString()}</span>
          </p>
        </div>
        {/* Current Unpaid */}
        <div className="flex flex-col gap-2 border border-black-500 rounded px-4 py-4 bg-red-300">
          <p className="flex justify-center gap-3">
            <span className="text-base">
              <Icon
                icon="heroicons-outline:banknotes"
                color="Green"
                className={`h-6 w-6`}
              />
            </span>
            <span className="font-bold">
              Periode Sekarang <b>(Unpaid)</b>
            </span>
          </p>
          <p>
            <span>Pertemuan : {summary.currCountUnpaid}</span>
            <br />
            <span>Honor : Rp. {summary.currPriceUnpaid.toLocaleString()}</span>
          </p>
        </div>
        {/* Next */}
        <div className="flex flex-col gap-2 border border-black-500 rounded px-4 py-4 bg-yellow-300">
          <p className="flex justify-center gap-3">
            <span className="text-base">
              <Icon
                icon="heroicons-outline:exclamation-circle"
                color="black"
                className={`h-6 w-6`}
              />
            </span>
            <span className="font-bold">Periode Selanjutnya</span>
          </p>
          <p>
            <span>Pertemuan : {summary.nextCount}</span>
            <br />
            <span>Honor : Rp. {summary.nextPrice.toLocaleString()}</span>
          </p>
        </div>
      </div>
    );
  };

  const handlePayAll = async (
    params,
    { showSuccess = false, loadingKey = "payment" } = {},
  ) => {
    const orderDetailIds = [...new Set(params.filter(Boolean))];
    if (orderDetailIds.length === 0) return false;

    try {
      setIsPaying(true);
      setPaymentLoadingKey(loadingKey);
      const response = await BayarPelatihByTrainer(orderDetailIds);
      if (response?.status < 200 || response?.status >= 300) {
        throw new Error("Pembayaran tidak berhasil diproses.");
      }

      // Ambil ulang data agar Reguler, Mutasi Masuk, Mutasi Keluar, dan
      // ringkasan selalu memakai status pembayaran terbaru dari server.
      await fetchRekapData({
        preserveMutationRows: true,
        paidOrderDetailIds: orderDetailIds,
      });

      if (showSuccess) {
        await showToast({
          icon: "success",
          title: "Pembayaran berhasil",
          text: `${orderDetailIds.length} pertemuan berhasil ditandai sudah dibayar.`,
        });
      }
      return true;
    } catch (error) {
      console.error("Error paying trainer:", error);
      await showToast({
        icon: "error",
        title: "Pembayaran gagal",
        text:
          error?.response?.data?.message ||
          error?.message ||
          "Terjadi kesalahan saat memproses pembayaran. Silakan coba lagi.",
      });
      return false;
    } finally {
      setIsPaying(false);
      setPaymentLoadingKey(null);
    }
  };

  function findOrderByDetailId(orders, orderDetailId) {
    let order = orders.find(
      (order) =>
        String(order.order_id) && Object.values(order).includes(orderDetailId),
    );
    if (!order) return null;

    let matchedKey = Object.keys(order).find(
      (key) =>
        order[key] === orderDetailId &&
        key.startsWith("p") &&
        key.endsWith("_order_detail_id"),
    );

    return matchedKey
      ? { order_id: order.order_id, matched_key: matchedKey }
      : null;
  }

  const checkIfGroupPayment = (data) => {
    let addOrderDetailID = [];

    data.forEach((orderDetailId) => {
      const result = findOrderByDetailId(listData.results, orderDetailId);

      if (result) {
        listData.results.forEach((item) => {
          if (item.order_id === result.order_id) {
            if (result.matched_key in item) {
              addOrderDetailID.push(item[result.matched_key]);
            }
          }
        });
      }
    });
    return addOrderDetailID.concat(data);
  };

  const handleBayarPerPertemuan = async (order_detail_id) => {
    if (!order_detail_id) return;
    if (isPaying) {
      await showToast({
        icon: "info",
        title: "Pembayaran sedang diproses",
        text: "Tunggu pembayaran sebelumnya selesai sebelum memproses pertemuan lain.",
      });
      return;
    }

    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Konfirmasi pembayaran",
      text: "Tandai pertemuan ini sebagai sudah dibayar?",
      showCancelButton: true,
      confirmButtonText: "Ya, bayar",
      cancelButtonText: "Batal",
      reverseButtons: true,
    });

    if (confirmation.isConfirmed) {
      await handlePayAll([order_detail_id], {
        showSuccess: true,
        loadingKey: `meeting:${order_detail_id}`,
      });
    }
  };

  const handleBayarPerOrder = async (e) => {
    try {
      if (!selectedPeriode) return;
      if (isPaying) {
        await showToast({
          icon: "info",
          title: "Pembayaran sedang diproses",
          text: "Tunggu pembayaran sebelumnya selesai sebelum memproses baris lain.",
        });
        return;
      }

      const periodeEnd = DateTime.fromFormat(
        selectedPeriode.end_date,
        "yyyy-MM-dd",
      );

      const filteredData = listDataBase.results.filter(
        (x) => x.order_id === e.order_id,
      );

      const unpaidOrderId = [];
      filteredData.forEach((element) => {
        for (let index = 1; index <= 8; index++) {
          const objDate = "p" + index;
          const objNamePaid = "p" + index + "_paid";
          const objNameOrderID = "p" + index + "_order_detail_id";

          if (
            !parsePaidStatus(element[objNamePaid]) &&
            element[objNameOrderID] &&
            element[objDate]
          ) {
            const pertemuanDate = parseMeetingDate(element[objDate]);
            // Semua tunggakan sampai akhir periode ikut dibayar, termasuk
            // pertemuan dari periode sebelumnya yang terlambat/tertunda.
            if (pertemuanDate.isValid && pertemuanDate <= periodeEnd) {
              unpaidOrderId.push(element[objNameOrderID]);
            }
          }
        }
      });

      const uniqueIds = [...new Set(unpaidOrderId.filter(Boolean))];
      if (uniqueIds.length === 0) {
        await showToast({
          icon: "info",
          title: "Sudah dibayar",
          text: "Tidak ada pertemuan tertunda pada order ini untuk periode terpilih.",
        });
        return;
      }

      const confirmation = await Swal.fire({
        icon: "warning",
        title: "Konfirmasi bayar order",
        html: `Tandai <b>${uniqueIds.length} pertemuan</b> milik <b>${toProperCase(e.student_fullname || "siswa ini")}</b> sebagai sudah dibayar?`,
        showCancelButton: true,
        confirmButtonText: "Ya, bayar",
        cancelButtonText: "Batal",
        reverseButtons: true,
      });

      if (confirmation.isConfirmed) {
        await handlePayAll(uniqueIds, {
          showSuccess: true,
          loadingKey: `order:${e.order_id}`,
        });
      }
    } catch (error) {
      console.error(error);
    }
  };

  const getUnpaidOrderDetailIds = (items) => {
    if (!selectedPeriode) return [];

    const periodeEnd = DateTime.fromFormat(
      selectedPeriode.end_date,
      "yyyy-MM-dd",
    );
    const unpaidOrderIds = [];

    items.forEach((item) => {
      for (let index = 1; index <= 8; index++) {
        const objDate = `p${index}`;
        const objNamePaid = `p${index}_paid`;
        const objNameOrderID = `p${index}_order_detail_id`;
        const pertemuanDate = parseMeetingDate(item[objDate]);

        if (
          !parsePaidStatus(item[objNamePaid]) &&
          item[objNameOrderID] &&
          pertemuanDate.isValid &&
          pertemuanDate <= periodeEnd
        ) {
          unpaidOrderIds.push(item[objNameOrderID]);
        }
      }
    });

    return [...new Set(unpaidOrderIds)];
  };

  const handleBayarSemua = async () => {
    try {
      if (!selectedPeriode) return;
      if (isPaying) {
        await showToast({
          icon: "info",
          title: "Pembayaran sedang diproses",
          text: "Tunggu pembayaran sebelumnya selesai sebelum menjalankan Bayar Semua.",
        });
        return;
      }
      const regularIds = getUnpaidOrderDetailIds(listData.results);
      const mutasiInIds = getUnpaidOrderDetailIds(listDataMutasiIn.results);
      const mutasiOutIds = getUnpaidOrderDetailIds(listDataMutasiOut.results);
      const periodeStart = DateTime.fromFormat(
        selectedPeriode.start_date,
        "yyyy-MM-dd",
      );
      const overdueIds = getUnpaidOrderDetailIds(listDataBase.results.filter(
        (item) => {
          for (let index = 1; index <= 8; index++) {
            const date = parseMeetingDate(item[`p${index}`]);
            if (
              date.isValid &&
              date < periodeStart &&
              !parsePaidStatus(item[`p${index}_paid`]) &&
              item[`p${index}_order_detail_id`]
            ) {
              return true;
            }
          }
          return false;
        },
      )).filter((id) => {
        const matchingItem = listDataBase.results.find((item) =>
          Object.values(item).includes(id),
        );
        if (!matchingItem) return false;
        for (let index = 1; index <= 8; index++) {
          if (matchingItem[`p${index}_order_detail_id`] === id) {
            return parseMeetingDate(matchingItem[`p${index}`]) < periodeStart;
          }
        }
        return false;
      });
      const unpaidOrderIds = [
        ...new Set([...regularIds, ...mutasiInIds, ...mutasiOutIds]),
      ].sort();

      if (unpaidOrderIds.length === 0) {
        await showToast({
          icon: "info",
          title: "Semua sudah dibayar",
          text: `Tidak ada pembayaran tertunda untuk ${selectedTrainer?.nickname || "coach ini"} pada periode ${selectedPeriode.name}.`,
        });
        return;
      }

      const confirmation = await Swal.fire({
        icon: "warning",
        title: "Konfirmasi bayar semua",
        html: `Tandai <b>${unpaidOrderIds.length} pertemuan</b> sebagai sudah dibayar?<br/><small>Tunggakan/telat: ${overdueIds.length} &bull; Reguler: ${regularIds.length} &bull; Mutasi Masuk: ${mutasiInIds.length} &bull; Mutasi Keluar: ${mutasiOutIds.length}</small>`,
        showCancelButton: true,
        confirmButtonText: "Ya, bayar semua",
        cancelButtonText: "Batal",
        reverseButtons: true,
      });

      if (confirmation.isConfirmed) {
        await handlePayAll(unpaidOrderIds, {
          showSuccess: true,
          loadingKey: "all",
        });
      }
    } catch (error) {
      console.error(error);
    }
  };

  const downloadExcelFile = async () => {
    try {
      if (isDownload || !selectedPeriode) return;
      const confirmation = await Swal.fire({
        icon: "question",
        title: "Export rekap bulanan?",
        text: `Download rekap untuk periode ${selectedPeriode.name}?`,
        showCancelButton: true,
        confirmButtonText: "Ya, export",
        cancelButtonText: "Batal",
        reverseButtons: true,
      });
      if (!confirmation.isConfirmed) return;

      setIsDownload(true);
      await ExportRekapBulanan(selectedPeriode.name);
      await showToast({
        icon: "success",
        title: "Export berhasil",
        text: "File rekap bulanan berhasil diunduh.",
      });
    } catch (error) {
      console.error("Error downloading the file:", error);
      await showToast({
        icon: "error",
        title: "Export gagal",
        text:
          error?.response?.data?.message ||
          "File rekap bulanan gagal diunduh. Silakan coba lagi.",
      });
    } finally {
      setIsDownload(false);
    }
  };

  return (
    <>
      <FilterSidebar
        open={isFilterOpen}
        onOpen={() => setIsFilterOpen(true)}
        onClose={() => setIsFilterOpen(false)}
        title="Filter Rekap Bulanan"
        activeCount={[selectedTrainer, selectedPeriode].filter(Boolean).length}
      >
        <div className="flex flex-col gap-4">
          <Select
            name="trainer-sidebar"
            label="Coach"
            placeholder="Pilih Coach"
            value={selectedTrainer?.trainer_id || ""}
            options={listTrainer.map((item) => ({
              value: item.trainer_id,
              label: item.nickname,
            }))}
            onChange={(e) =>
              setSelectedTrainer(
                listTrainer.find(
                  (item) => item.trainer_id === e.target.value,
                ) || null,
              )
            }
          />
          <Select
            name="periode-sidebar"
            label="Periode"
            placeholder="Pilih Periode"
            value={selectedPeriode?.name || ""}
            options={listPeriode.map((item) => ({
              value: item.name,
              label: item.name,
            }))}
            onChange={(e) =>
              setSelectedPeriode(
                listPeriode.find((item) => item.name === e.target.value) ||
                  null,
              )
            }
          />
        </div>
      </FilterSidebar>
      <div className="grid grid-cols-1 justify-end">
        <Card
          title={
            <div className="flex flex-wrap items-center gap-2 normal-case">
              <span>Rekap Bulanan</span>
              {selectedTrainer && (
                <span className="inline-flex items-center rounded bg-primary-500 bg-opacity-10 px-2 py-1 text-xs font-medium leading-none text-primary-500">
                  {selectedTrainer.nickname}
                </span>
              )}
              {selectedPeriode && (
                <span className="inline-flex items-center rounded bg-slate-100 px-2 py-1 text-xs font-medium leading-none text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                  {selectedPeriode.name}
                </span>
              )}
            </div>
          }
        >
          <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
            <div className="flex gap-2 mb:py-5 pl-4 gap-3 items-center">
              {isDownload ? (
                <div className="flex flex-row justify-center gap-2">
                  <span>Downloading</span>
                  <div className="w-5 h-5 border-4 border-t-blue-500 border-gray-300 rounded-full animate-spin"></div>
                </div>
              ) : (
                grants.can("export") && <button
                  type="button"
                  className="btn btn-success text-center h-9 py-1 px-5 w-max "
                  onClick={() => downloadExcelFile()}
                  disabled={isDownload}
                >
                  <div className="flex flex-row align-center gap-1">
                    <Icon
                      icon="heroicons-outline:arrow-down-on-square-stack"
                      color="Green"
                      className={`h-6 w-6`}
                    />
                    <span>Export Periode</span>
                  </div>
                </button>
              )}
            </div>
            {listDataBase.results.length > 0 ? (
              <div className="flex flex-row-reverse content-end pt-3 flex-1">
                {grants.can("pay") && <button
                  type="button"
                  className="btn text-center border border-black-500 rounded p-4 disabled:cursor-not-allowed disabled:opacity-60"
                  onClick={() => handleBayarSemua()}
                  disabled={paymentLoadingKey === "all"}
                >
                  <div className="flex flex-row gap-3 items-center">
                    <Icon
                      icon="heroicons-outline:banknotes"
                      color="green"
                      className={`h-6 w-6`}
                    />
                    <div className="flex flex-col">
                      <span>
                        {paymentLoadingKey === "all"
                          ? "Memproses..."
                          : "Bayar semua"}
                      </span>
                      <span>
                        {unpaidList.length > 0 ? (
                          <span>{unpaidList.length} belum dibayar</span>
                        ) : (
                          "Sudah Dibayar"
                        )}
                      </span>
                    </div>
                  </div>
                </button>}
              </div>
            ) : null}
          </div>
          <PeriodSummary />
          {filtersLoading || isLoading ? (
            <SkeletionTable />
          ) : (
            <Tab.Group>
              <Tab.List className="flex flex-wrap gap-2 py-4">
                {[
                  { label: "Reguler", count: listData.results.length },
                  {
                    label: "Mutasi Masuk",
                    count: listDataMutasiIn.results.length,
                  },
                  {
                    label: "Mutasi Keluar",
                    count: listDataMutasiOut.results.length,
                  },
                ].map((item) => (
                  <Tab
                    key={item.label}
                    className={({ selected }) =>
                      `rounded px-4 py-2 text-sm font-medium ${
                        selected
                          ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                      }`
                    }
                  >
                    {item.label} ({item.count})
                  </Tab>
                ))}
              </Tab.List>
              <Tab.Panels>
                <Tab.Panel>
                  {listData.results.length > 0 ? (
                    <>
                      <Table
                        tableId={"rekap-bulanan"}
                        listData={listData}
                        listColumn={COLUMNS}
                      />
                    </>
                  ) : (
                    <p>No data available</p>
                  )}
                </Tab.Panel>
                <Tab.Panel>
                  {listDataMutasiIn.results.length > 0 ? (
                    <Table
                      tableId={"rekap-bulanan-mutasi-in"}
                      listData={listDataMutasiIn}
                      listColumn={COLUMNS}
                    />
                  ) : (
                    <p>No data available</p>
                  )}
                </Tab.Panel>
                <Tab.Panel>
                  {listDataMutasiOut.results.length > 0 ? (
                    <Table
                      tableId={"rekap-bulanan-mutasi-out"}
                      listData={listDataMutasiOut}
                      listColumn={COLUMNS}
                    />
                  ) : (
                    <p>No data available</p>
                  )}
                </Tab.Panel>
              </Tab.Panels>
            </Tab.Group>
          )}
          {detailModalVisible && (
            <Modal
              title="Detail Order"
              activeModal={detailModalVisible} // Tie to modalVisible state
              onClose={() => setDetailModalVisible(false)} // Close modal when needed
              className="max-w-5xl"
            >
              <DetailOrder
                state={{ data: modalData }}
                updateParentData={updatedListData}
                fromRekap={true}
              />
            </Modal>
          )}
          {editModalVisible && (
            <Modal
              title="Edit Order"
              activeModal={editModalVisible} // Tie to modalVisible state
              onClose={() => setEditModalVisible(false)} // Close modal when needed
              className="max-w-5xl"
            >
              <EditModal
                defaultOrder={modalData}
                onClose={() => setEditModalVisible(false)}
                isEdit={(e) => setisEdited(e)}
              />
            </Modal>
          )}
        </Card>
      </div>
    </>
  );
};

export default RekapBulanan;

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Tab } from "@headlessui/react";
import Swal from "sweetalert2";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import Search from "@/components/globals/table/search";
import Table from "@/components/globals/table/table";
import TableAction from "@/components/globals/table/tableAction";
import {
  claimAutoFollowUp,
  completeAutoFollowUp,
} from "@/axios/autoFollowUp";
import { getUsersAll } from "@/axios/userManagement/user";
import { useAutoFollowUpSocket } from "@/hooks/useAutoFollowUpSocket";

const STATUSES = [
  { key: "waiting", label: "Menunggu", apiStatus: "pending", requestId: "tab-pending" },
  { key: "followup", label: "Sedang di Follow Up", apiStatus: "in_progress", requestId: "tab-in-progress" },
  { key: "hold", label: "Menunggu Keputusan", apiStatus: null, requestId: null },
  { key: "renewed", label: "Perpanjang", apiStatus: "completed_renewed", requestId: "tab-completed-renewed" },
  { key: "rejected", label: "Menolak Perpanjangan", apiStatus: "completed_not_renewed", requestId: "tab-completed-not-renewed" },
];

const STATUS_ALIASES = {
  waiting: "waiting", pending: "waiting", unclaimed: "waiting", menunggu: "waiting",
  followup: "followup", claimed: "followup", in_progress: "followup", processing: "followup",
  hold: "hold", held: "hold", on_hold: "hold", ditahan: "hold",
  renewed: "renewed", renew: "renewed", extended: "renewed", perpanjang: "renewed", completed_renewed: "renewed",
  rejected: "rejected", reject: "rejected", declined: "rejected", ditolak: "rejected", completed_not_renewed: "rejected",
};

const firstValue = (...values) => values.find((value) => value !== undefined && value !== null && value !== "");
const displayValue = (...values) => firstValue(...values) ?? "-";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return String(value);
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const normalizeStatus = (row, fallbackStatus) => {
  if (row?.is_renew === true) return "renewed";
  const rawStatus = String(firstValue(row?.status, row?.followup_status, row?.state, fallbackStatus, "waiting"))
    .trim().toLowerCase().replace(/[ -]+/g, "_");
  if (row?.is_renew === false && (rawStatus.includes("complete") || firstValue(row.completed_at, row.finished_at))) return "rejected";
  if (row?.is_progress === true && rawStatus === "waiting") return "followup";
  return STATUS_ALIASES[rawStatus] ?? (rawStatus.includes("renew") ? "renewed" : rawStatus.includes("reject") ? "rejected" : rawStatus.includes("claim") || rawStatus.includes("progress") ? "followup" : "waiting");
};

const normalizeRow = (row, fallbackStatus, index) => {
  const student = row?.student ?? row?.siswa ?? {};
  const trainer = row?.trainer ?? row?.coach ?? row?.pelatih ?? {};
  const admin = row?.admin ?? row?.pic ?? row?.claimed_by ?? row?.claimed_by_user ?? row?.claimer ?? row?.assignee ?? {};
  const order = row?.order ?? {};
  const schedule = row?.schedule ?? row?.jadwal ?? {};
  const orderId = firstValue(
    row?.order_id,
    row?.id_order,
    row?.order_uuid,
    row?.active_order_id,
    order?.id,
    order?.order_id,
    order?.uuid,
    typeof order === "string" || typeof order === "number" ? order : null,
  );
  const adminId = firstValue(row?.pic_id, admin?.user_id, admin?.id, typeof admin === "string" ? admin : null);
  const adminName = displayValue(
    row?.admin_name, row?.pic_name, row?.pic_fullname, row?.pic_username,
    row?.claimed_by_name, row?.claimed_by_username, admin?.name, admin?.full_name,
    admin?.fullname, admin?.username, typeof admin === "string" ? admin : null,
  );
  const followUpCount = firstValue(row?.follow_up_count, row?.followup_count, row?.attempt_count, row?.attempts_count, Array.isArray(row?.attempts) ? row.attempts.length : null, 0);
  const followUpDate = formatDate(firstValue(row?.follow_up_date, row?.followup_date, row?.next_follow_up_at, row?.follow_up_at, row?.claimed_at, row?.in_progress_date));
  const historySource = [row?.follow_up_history, row?.followup_history, row?.history, row?.attempts].find(Array.isArray) ?? [];
  const followUpHistory = historySource.map((item, historyIndex) => {
    const historyAdmin = item?.admin ?? item?.pic ?? item?.created_by ?? {};
    return {
      id: firstValue(item?.id, item?.followup_id, `${historyIndex + 1}`),
      number: firstValue(item?.follow_up_number, item?.followup_number, item?.attempt_number, item?.sequence, historyIndex + 1),
      adminId: firstValue(item?.admin_id, item?.pic_id, item?.created_by_id, historyAdmin?.user_id, historyAdmin?.id),
      admin: displayValue(item?.admin_name, item?.pic_name, item?.created_by_name, historyAdmin?.name, historyAdmin?.full_name, historyAdmin?.username),
      date: formatDate(firstValue(item?.follow_up_date, item?.followup_date, item?.created_at, item?.date)),
    };
  });
  const studentId = firstValue(
    row?.student_id,
    row?.id_student,
    row?.student_uuid,
    row?.siswa_id,
    student?.id,
    student?.student_id,
    student?.uuid,
    typeof student === "string" || typeof student === "number" ? student : null,
  );

  return {
    ...row,
    id: firstValue(row?.id, row?.followup_id, `${orderId ?? "order"}-${studentId ?? index}`),
    orderId,
    studentId,
    adminId,
    admin: adminName,
    coach: displayValue(row?.trainer_nickname, row?.trainer_name, row?.coach_name, trainer?.nickname, trainer?.name, trainer?.full_name, typeof trainer === "string" ? trainer : null),
    student: displayValue(row?.student_name, row?.siswa_name, student?.name, student?.full_name, typeof student === "string" ? student : null),
    day: displayValue(row?.day, row?.schedule_day, row?.hari, schedule?.day, schedule?.hari),
    time: String(displayValue(row?.time, row?.schedule_time, row?.jam, schedule?.time, schedule?.jam)).replace(":", ".").slice(0, 5),
    followUp: followUpCount,
    followUpHistory: followUpHistory.length ? followUpHistory : Number(followUpCount) > 0 ? [{ id: "current", number: followUpCount, adminId, admin: adminName, date: followUpDate }] : [],
    lastMeet: formatDate(firstValue(row?.last_meeting, row?.last_meet, row?.last_session_at, row?.last_schedule_date, row?.in_progress_date, row?.completed_at)),
    followUpDate,
    note: firstValue(row?.note, row?.notes, row?.rejection_note, row?.reject_note, row?.catatan) ?? "",
    status: normalizeStatus(row, fallbackStatus),
    phone: displayValue(row?.phone, row?.phone_number, row?.whatsapp, row?.whatsapp_number, student?.phone, student?.phone_number),
    package: displayValue(row?.package_name, row?.product_name, row?.paket_name, order?.package_name, order?.product_name),
  };
};

const extractRows = (payload) => {
  if (Array.isArray(payload)) return payload.map((row, index) => normalizeRow(row, null, index));
  if (!payload || typeof payload !== "object") return [];

  const directRows = [payload.results, payload.rows, payload.items, payload.followups].find(Array.isArray);
  if (directRows) return directRows.map((row, index) => normalizeRow(row, null, index));

  const groups = [
    ["waiting", ["waiting", "pending", "unclaimed"]],
    ["followup", ["followup", "claimed", "in_progress", "processing"]],
    ["hold", ["hold", "held", "on_hold"]],
    ["renewed", ["renewed", "renew", "extended", "completed"]],
    ["rejected", ["rejected", "reject", "declined"]],
  ];
  return groups.flatMap(([status, keys]) => {
    const values = keys.map((key) => payload[key]).find(Array.isArray) ?? [];
    return values.map((row, index) => normalizeRow(row, status, index));
  });
};

const getErrorMessage = (error) => firstValue(
  error?.response?.data?.detail,
  error?.response?.data?.message,
  error?.response?.data?.error,
  error?.message,
  "Terjadi kesalahan saat memproses Auto Follow Up.",
);

const AutoFollowUp = () => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [query, setQuery] = useState("");
  const [selectedRow, setSelectedRow] = useState(null);
  const [processingIds, setProcessingIds] = useState({});
  const [adminNames, setAdminNames] = useState({});
  const [holdRows, setHoldRows] = useState([]);
  const [heldRowIds, setHeldRowIds] = useState(() => new Set());
  const [localNotes, setLocalNotes] = useState({});
  const selectedStatus = STATUSES[selectedIndex];
  const {
    dataByStatus,
    countsByStatus,
    loadingByStatus,
    refresh,
  } = useAutoFollowUpSocket();
  const socketData = selectedStatus.key === "hold" ? holdRows : dataByStatus[selectedStatus.apiStatus] ?? [];
  const isLoading = selectedStatus.apiStatus ? Boolean(loadingByStatus[selectedStatus.apiStatus]) : false;
  useEffect(() => {
    let isMounted = true;
    getUsersAll({ page: 1, page_size: 1000 })
      .then((response) => {
        if (!isMounted) return;
        const users = response?.data?.results ?? response?.data ?? [];
        if (!Array.isArray(users)) return;
        setAdminNames(Object.fromEntries(users.map((user) => {
          const id = firstValue(user?.user_id, user?.id);
          const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim();
          const name = displayValue(user?.full_name, user?.fullname, user?.name, fullName, user?.username);
          return [String(id), name];
        }).filter(([id]) => id && id !== "undefined")));
      })
      .catch((userError) => console.error("Failed to load admin names:", userError));
    return () => { isMounted = false; };
  }, []);

  const rows = useMemo(() => extractRows(socketData).map((row) => {
    const adminKey = String(row.adminId ?? row.admin ?? "");
    const resolvedHistory = row.followUpHistory.map((item) => {
      const historyAdminKey = String(item.adminId ?? "");
      return { ...item, admin: UUID_PATTERN.test(historyAdminKey) ? adminNames[historyAdminKey] ?? "Nama admin tidak tersedia" : item.admin };
    });
    const rowWithLocalData = { ...row, followUpHistory: resolvedHistory, note: localNotes[row.id] ?? row.note };
    if (!UUID_PATTERN.test(adminKey)) return rowWithLocalData;
    return {
      ...rowWithLocalData,
      admin: adminNames[adminKey] ?? "Nama admin tidak tersedia",
    };
  }).filter((row) => row.status === "hold" || !heldRowIds.has(String(row.id))), [adminNames, heldRowIds, localNotes, socketData]);
  const activeStatus = selectedStatus.key;

  const counts = useMemo(() => Object.fromEntries(
    STATUSES.map(({ key, apiStatus }) => [
      key,
      key === "hold"
        ? holdRows.length
        : Math.max(0, Number(countsByStatus[apiStatus] ?? dataByStatus[apiStatus]?.length ?? 0) - (key === "followup" ? holdRows.length : 0)),
    ]),
  ), [countsByStatus, dataByStatus, holdRows.length]);

  const totalCount = counts.waiting + counts.followup + counts.hold + counts.renewed + counts.rejected;

  const summaryCards = [
    {
      label: "Total Follow Up",
      value: totalCount,
      helper: "Seluruh data",
      icon: "heroicons-outline:user-group",
      cardClass: "border-indigo-200 bg-indigo-50/90 dark:border-indigo-500/30 dark:bg-indigo-500/10",
      iconClass: "bg-indigo-100 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:ring-indigo-500/30",
      valueClass: "text-indigo-800 dark:text-indigo-200",
    },
    {
      label: "Menunggu",
      value: counts.waiting,
      helper: "Belum ditindaklanjuti",
      icon: "heroicons-outline:clock",
      cardClass: "border-amber-200 bg-amber-50/90 dark:border-amber-500/30 dark:bg-amber-500/10",
      iconClass: "bg-amber-100 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-500/30",
      valueClass: "text-amber-800 dark:text-amber-200",
    },
    {
      label: "Sedang di Follow Up",
      value: counts.followup,
      helper: "Sedang diproses",
      icon: "heroicons-outline:chat-bubble-left-right",
      cardClass: "border-sky-200 bg-sky-50/90 dark:border-sky-500/30 dark:bg-sky-500/10",
      iconClass: "bg-sky-100 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:ring-sky-500/30",
      valueClass: "text-sky-800 dark:text-sky-200",
    },
    {
      label: "Berhasil Perpanjang",
      value: counts.renewed,
      helper: `${totalCount ? Math.round((counts.renewed / totalCount) * 100) : 0}% dari total data`,
      icon: "heroicons-outline:check-circle",
      cardClass: "border-emerald-200 bg-emerald-50/90 dark:border-emerald-500/30 dark:bg-emerald-500/10",
      iconClass: "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:ring-emerald-500/30",
      valueClass: "text-emerald-800 dark:text-emerald-200",
    },
    {
      label: "Menolak Perpanjangan",
      value: counts.rejected,
      helper: `${totalCount ? Math.round((counts.rejected / totalCount) * 100) : 0}% dari total data`,
      icon: "heroicons-outline:x-circle",
      cardClass: "border-rose-200 bg-rose-50/90 dark:border-rose-500/30 dark:bg-rose-500/10",
      iconClass: "bg-rose-100 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:ring-rose-500/30",
      valueClass: "text-rose-800 dark:text-rose-200",
    },
  ];

  const visibleRows = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return rows.filter(
      (row) => row.status === activeStatus && (!keyword || [row.admin, row.coach, row.student, row.day].some((value) => String(value ?? "").toLowerCase().includes(keyword))),
    );
  }, [activeStatus, query, rows]);

  const runMutation = useCallback(async (row, action, successMessage) => {
    if (!row.orderId || !row.studentId) {
      await Swal.fire("Data belum lengkap", "ID order atau siswa tidak ditemukan pada data follow up. Silakan muat ulang halaman atau hubungi tim backend.", "warning");
      return;
    }

    const processingKey = `${row.orderId}-${row.studentId}`;
    setProcessingIds((current) => ({ ...current, [processingKey]: true }));
    Swal.fire({
      title: "Sedang memproses",
      text: "Mohon tunggu, permintaan Anda sedang diproses.",
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading(),
    });
    try {
      await action(row.orderId, row.studentId);
      await Swal.fire({ icon: "success", title: "Berhasil", text: successMessage, timer: 1500, showConfirmButton: false });
      refresh();
    } catch (mutationError) {
      console.error("Auto Follow Up mutation failed:", mutationError);
      await Swal.fire("Gagal", String(getErrorMessage(mutationError)), "error");
    } finally {
      setProcessingIds((current) => {
        const next = { ...current };
        delete next[processingKey];
        return next;
      });
    }
  }, [refresh]);

  const handleClaim = useCallback(async (row) => {
    const confirmation = await Swal.fire({
      icon: "question",
      title: "Konfirmasi klaim",
      text: `Klaim follow up ${row.student}?`,
      showCancelButton: true,
      confirmButtonText: "Ya, klaim",
      cancelButtonText: "Batal",
      confirmButtonColor: "#0ea5e9",
    });
    if (!confirmation.isConfirmed) return;

    await runMutation(
      row,
      claimAutoFollowUp,
      "Follow up berhasil diklaim.",
    );
  }, [runMutation]);

  const handleDetail = useCallback((row) => setSelectedRow(row), []);

  const handleHold = useCallback((row) => {
    setHoldRows((current) => current.some((item) => item.id === row.id)
      ? current
      : [...current, { ...row, status: "hold" }]);
    setHeldRowIds((current) => new Set(current).add(String(row.id)));
  }, []);

  const handleResume = useCallback((row) => {
    setHoldRows((current) => current.filter((item) => item.id !== row.id));
    setHeldRowIds((current) => {
      const next = new Set(current);
      next.delete(String(row.id));
      return next;
    });
  }, []);

  const handleEditNote = useCallback(async (row) => {
    const result = await Swal.fire({
      title: row.note ? "Edit catatan" : "Tambah catatan",
      input: "textarea",
      inputLabel: "Catatan penolakan",
      inputPlaceholder: "Tambahkan catatan penolakan...",
      inputValue: row.note ?? "",
      inputAttributes: { "aria-label": `Catatan penolakan ${row.student}` },
      showCancelButton: true,
      confirmButtonText: "Simpan",
      cancelButtonText: "Batal",
      confirmButtonColor: "#0f172a",
      inputValidator: (value) => !value?.trim() ? "Catatan wajib diisi." : undefined,
    });
    if (!result.isConfirmed) return;
    setLocalNotes((current) => ({ ...current, [row.id]: result.value.trim() }));
  }, []);

  const handleComplete = useCallback(async (row, isRenew) => {
    let rejectionNote = "";
    if (!isRenew) {
      const noteResult = await Swal.fire({
        icon: "warning",
        title: "Catatan penolakan",
        input: "textarea",
        inputLabel: "Catatan",
        inputPlaceholder: "Tulis alasan atau catatan penolakan...",
        inputAttributes: { "aria-label": "Catatan penolakan" },
        showCancelButton: true,
        confirmButtonText: "Lanjutkan",
        cancelButtonText: "Batal",
        inputValidator: (value) => !value?.trim() ? "Catatan wajib diisi." : undefined,
      });
      if (!noteResult.isConfirmed) return;
      rejectionNote = noteResult.value.trim();
    }
    const confirmation = await Swal.fire({
      icon: isRenew ? "question" : "warning",
      title: isRenew ? "Konfirmasi perpanjangan" : "Konfirmasi penolakan",
      text: isRenew
        ? `Tandai ${row.student} berhasil memperpanjang paket?`
        : `Tandai ${row.student} tidak memperpanjang paket?`,
      showCancelButton: true,
      confirmButtonText: isRenew ? "Ya, perpanjang" : "Ya, tolak",
      cancelButtonText: "Batal",
      confirmButtonColor: isRenew ? "#ec4899" : "#ef4444",
    });
    if (!confirmation.isConfirmed) return;

    if (!isRenew) setLocalNotes((current) => ({ ...current, [row.id]: rejectionNote }));

    await runMutation(
      row,
      (orderId, studentId) => completeAutoFollowUp(orderId, studentId, isRenew),
      isRenew ? "Follow up selesai sebagai perpanjangan." : "Follow up selesai sebagai penolakan.",
    );
  }, [runMutation]);

  const columns = useMemo(() => [
    {
      Header: "Admin",
      accessor: "admin",
      minWidth: 170,
      Cell: ({ row, cell }) => row.original.status === "waiting"
        ? <span className="text-slate-400">Belum diklaim</span>
        : cell.value,
    },
    { Header: "Pelatih", accessor: "coach", minWidth: 150 },
    { Header: "Siswa", accessor: "student", minWidth: 170, Cell: ({ cell }) => <span className="font-medium text-slate-900 dark:text-white">{cell.value}</span> },
    { Header: "Hari", accessor: "day", minWidth: 100 },
    { Header: "Jam", accessor: "time", minWidth: 110, Cell: ({ cell }) => `${cell.value} WIB` },
    {
      Header: "History Follow Up",
      accessor: "followUpHistory",
      minWidth: 300,
      Cell: ({ cell }) => cell.value.length ? (
        <div className="min-w-[260px] divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800/50">
          {cell.value.map((item) => (
            <div key={item.id} className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-3 py-2.5">
              <span className="row-span-2 inline-flex h-7 min-w-[2.25rem] items-center justify-center rounded-md bg-primary-500/10 px-2 text-xs font-bold text-primary-600 dark:text-primary-300">
                #{item.number}
              </span>
              <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">{item.admin}</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{item.date}</span>
            </div>
          ))}
        </div>
      ) : (
        <span className="text-sm italic text-slate-400">Belum ada history</span>
      ),
    },
    { Header: "Terakhir Latihan", accessor: "lastMeet", minWidth: 180 },
    ...(activeStatus === "followup" ? [{ Header: "Tanggal Follow Up", accessor: "followUpDate", minWidth: 170 }] : []),
    ...(activeStatus === "rejected" ? [{
      Header: "Catatan",
      accessor: "note",
      minWidth: 280,
      Cell: ({ row }) => (
        <div className="min-w-[240px] space-y-2">
          <p className={`line-clamp-3 break-words text-sm leading-5 ${row.original.note ? "text-slate-600 dark:text-slate-300" : "italic text-slate-400"}`}>
            {row.original.note || "Belum ada catatan"}
          </p>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              handleEditNote(row.original);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-primary-500/50 dark:hover:bg-primary-500/10"
          >
            <Icon icon={row.original.note ? "heroicons-outline:pencil-square" : "heroicons-outline:plus"} width={14} />
            {row.original.note ? "Edit Catatan" : "Tambah Catatan"}
          </button>
        </div>
      ),
    }] : []),
    {
      Header: "Action", accessor: "action", id: "action", sticky: "right", minWidth: 210, disableSortBy: true,
      Cell: ({ row }) => {
        const data = row.original;
        const processingKey = `${data.orderId}-${data.studentId}`;
        const isProcessing = Boolean(processingIds[processingKey]);
        const detailAction = {
          name: "Detail Paket",
          icon: "heroicons-outline:eye",
          onClick: () => handleDetail(data),
          className: "shadow-sm transition-colors bg-success-500/15 text-success-600 hover:bg-success-500 hover:text-white dark:bg-success-500/20 dark:text-success-200",
        };
        const actionsByStatus = {
          waiting: [{
            name: "Klaim",
            icon: "heroicons-outline:hand-raised",
            onClick: () => handleClaim(data),
            disabled: isProcessing,
            isLoading: isProcessing,
            className: "shadow-sm transition-colors bg-info-500/15 text-info-600 hover:bg-info-500 hover:text-white dark:bg-info-500/20 dark:text-info-200",
          }],
          followup: [
            detailAction,
            {
              name: "Tunda Keputusan",
              icon: "heroicons-outline:clock",
              onClick: () => handleHold(data),
              className: "shadow-sm transition-colors bg-amber-500/15 text-amber-600 hover:bg-amber-500 hover:text-white dark:bg-amber-500/20 dark:text-amber-200",
            },
            {
              name: "Perpanjang Paket",
              icon: "heroicons:heart",
              onClick: () => handleComplete(data, true),
              disabled: isProcessing,
              isLoading: isProcessing,
              className: "shadow-sm transition-colors bg-pink-500/15 text-pink-600 hover:bg-pink-500 hover:text-white dark:bg-pink-500/20 dark:text-pink-200",
            },
            {
              name: "Tolak",
              icon: "heroicons-outline:x-circle",
              onClick: () => handleComplete(data, false),
              disabled: isProcessing,
              isLoading: isProcessing,
              className: "shadow-sm transition-colors bg-danger-500/15 text-danger-600 hover:bg-danger-500 hover:text-white dark:bg-danger-500/20 dark:text-danger-200",
            },
          ],
          renewed: [detailAction],
          rejected: [detailAction],
          hold: [
            detailAction,
            {
              name: "Lanjutkan Follow Up",
              icon: "heroicons-outline:play-circle",
              onClick: () => handleResume(data),
              className: "shadow-sm transition-colors bg-info-500/15 text-info-600 hover:bg-info-500 hover:text-white dark:bg-info-500/20 dark:text-info-200",
            },
          ],
        };
        const actions = actionsByStatus[data.status] ?? [];

        return <div className={`mx-auto grid w-fit gap-2 ${data.status === "followup" || actions.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
          {actions.map((action) => <TableAction key={action.name} action={action} row={row} />)}
        </div>;
      },
    },
  ], [activeStatus, handleClaim, handleComplete, handleDetail, handleEditNote, handleHold, handleResume, processingIds]);

  return <div className="grid grid-cols-1 justify-end">
    <Card title="Auto Follow Up">
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {summaryCards.map((item) => (
          <div
            key={item.label}
            className={`flex items-center gap-3 rounded-xl border p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${item.cardClass}`}
          >
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${item.iconClass}`}>
              <Icon icon={item.icon} width={20} height={20} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-600 dark:text-slate-300">
                {item.label}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className={`text-xl font-bold ${item.valueClass}`}>
                  {item.value}
                </span>
                <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {item.helper}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Search searchValue={query} handleSearch={setQuery} placeholder="Pencarian" />

      <Tab.Group selectedIndex={selectedIndex} onChange={setSelectedIndex}>
        <Tab.List className="mb-5 flex min-w-0 gap-1 overflow-x-auto rounded-lg border border-slate-200/70 bg-slate-50 p-1 dark:border-slate-700/70 dark:bg-slate-800/60">
          {STATUSES.map((status) => <Tab as={React.Fragment} key={status.key}>
            {({ selected }) => <button
              type="button"
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition focus:outline-none ${
                selected
                  ? "bg-primary-500 text-white shadow-sm ring-1 ring-primary-400"
                  : "text-slate-600 hover:bg-white hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
              }`}
            >
              {status.label}
              <span className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                selected
                  ? "bg-white/80 text-slate-700"
                  : "bg-white/70 text-slate-600 dark:bg-slate-900/70 dark:text-slate-200"
              }`}>{counts[status.key]}</span>
            </button>}
          </Tab>)}
        </Tab.List>
        <Tab.Panels>
          {STATUSES.map((status) => <Tab.Panel key={status.key}>
            {isLoading && !rows.length && <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Icon icon="heroicons-outline:arrow-path" className="animate-spin" />
              Memuat data Auto Follow Up...
            </div>}
            <Table
              tableId={`auto-follow-up-${status.key}`}
              listData={{ count: visibleRows.length, results: visibleRows }}
              listColumn={columns}
              isAction={false}
              isPagination={false}
              actionColumnClass="min-w-[10rem]"
              tableMinWidth={1080}
            />
            <div className="mt-4 text-sm text-slate-500 dark:text-slate-400">Menampilkan {visibleRows.length} data</div>
          </Tab.Panel>)}
        </Tab.Panels>
      </Tab.Group>
    </Card>

    <Modal activeModal={Boolean(selectedRow)} onClose={() => setSelectedRow(null)} title="Detail Follow Up" centered className="max-w-lg">
      {selectedRow && <div className="space-y-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {[
            ["Siswa", selectedRow.student], ["Paket", selectedRow.package], ["Admin", selectedRow.admin], ["Pelatih", selectedRow.coach],
            ["Nomor WhatsApp", selectedRow.phone], ["Jadwal", `${selectedRow.day}, ${selectedRow.time} WIB`],
            ["Terakhir Latihan", selectedRow.lastMeet], ["History Follow Up", selectedRow.followUp],
          ].map(([label, value]) => <div key={label}>
            <div className="mb-1 text-xs text-slate-400">{label}</div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{value}</div>
          </div>)}
        </div>
        <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-700">
          <button type="button" onClick={() => setSelectedRow(null)} className="btn btn-dark">Tutup</button>
        </div>
      </div>}
    </Modal>
  </div>;
};

export default AutoFollowUp;

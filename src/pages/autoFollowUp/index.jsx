import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Tab } from "@headlessui/react";
import Swal from "sweetalert2";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import Tooltip from "@/components/ui/Tooltip";
import Loading from "@/components/Loading";
import Search from "@/components/globals/table/search";
import Table from "@/components/globals/table/table";
import TableAction from "@/components/globals/table/tableAction";
import PaginationComponent from "@/components/globals/table/pagination";
import {
  claimAutoFollowUp,
  completeAutoFollowUp,
  holdAutoFollowUp,
  recordAutoFollowUpAttempt,
  saveAutoFollowUpNote,
} from "@/axios/autoFollowUp";
import { getUsersAll } from "@/axios/userManagement/user";
import { useAutoFollowUpSocket } from "@/hooks/useAutoFollowUpSocket";

const STATUSES = [
  { key: "waiting", label: "Menunggu", dataKey: "pending", rowStatus: "waiting" },
  { key: "followup1", label: "FU 1", dataKey: "followup-1", rowStatus: "followup" },
  { key: "followup2", label: "FU 2", dataKey: "followup-2", rowStatus: "followup" },
  { key: "followup3", label: "FU 3", dataKey: "followup-3", rowStatus: "followup" },
  { key: "hold", label: "Menunggu Keputusan", dataKey: "hold", rowStatus: "hold" },
  { key: "renewed", label: "Perpanjang", dataKey: "completed_renewed", rowStatus: "renewed" },
  { key: "rejected", label: "Menolak Perpanjangan", dataKey: "completed_not_renewed", rowStatus: "rejected" },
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
const NOTE_MAX_LENGTH = 500;
const NOTE_INPUT_ATTRIBUTES = { maxlength: String(NOTE_MAX_LENGTH) };
const validateNoteLength = (value) => String(value ?? "").trim().length > NOTE_MAX_LENGTH
  ? `Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`
  : undefined;
const createNoteCounter = (label) => () => {
  const input = Swal.getInput();
  const inputLabel = Swal.getPopup()?.querySelector(".swal2-input-label");
  if (!input || !inputLabel) return;

  const updateCounter = () => {
    inputLabel.textContent = `${label} (${input.value.length}/${NOTE_MAX_LENGTH} karakter)`;
  };

  inputLabel.classList.add("break-words", "px-4", "text-center", "leading-5");
  updateCounter();
  input.addEventListener("input", updateCounter);
};

const getWhatsAppUrl = (phone) => {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const internationalNumber = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${internationalNumber}`;
};

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return String(value);
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const formatFollowUpDay = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "-";
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: "Asia/Jakarta" }).format(date);
};

const formatFollowUpTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "-";
  return `${new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" }).format(date).replace(":", ".")} WIB`;
};

const normalizeStatus = (row, fallbackStatus) => {
  const backendStatus = row?.status_followup;
  if (Object.hasOwn(STATUS_ALIASES, backendStatus)) return STATUS_ALIASES[backendStatus];

  if (row?.is_renew === true) return "renewed";
  const rawStatus = String(firstValue(row?.status, backendStatus, row?.followup_status, row?.state, fallbackStatus, "waiting"))
    .trim().toLowerCase().replace(/[ -]+/g, "_");
  if (row?.is_renew === false && (rawStatus.includes("complete") || firstValue(row.completed_at, row.finished_at))) return "rejected";
  if (row?.is_progress === true && rawStatus === "waiting") return "followup";
  return STATUS_ALIASES[rawStatus] ?? (rawStatus.includes("renew") ? "renewed" : rawStatus.includes("reject") ? "rejected" : rawStatus.includes("claim") || rawStatus.includes("progress") ? "followup" : "waiting");
};

const normalizeRow = (row, fallbackStatus, index) => {
  const students = Array.isArray(row?.students) ? row.students : [];
  const student = row?.student ?? row?.siswa ?? students[0] ?? {};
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
  const followUpCount = firstValue(row?.followup_number, row?.follow_up_number, row?.follow_up_count, row?.followup_count, row?.attempt_count, row?.attempts_count, Array.isArray(row?.attempts) ? row.attempts.length : null, 0);
  const explicitFollowUpStage = Number(firstValue(row?.followup_stage, row?.follow_up_stage, row?.stage));
  const followUpStage = [1, 2, 3].includes(explicitFollowUpStage)
    ? explicitFollowUpStage
    : Math.min(3, Math.max(1, (Number(followUpCount) || 0) + 1));
  const followUpDate = formatDate(firstValue(row?.progress_date, row?.follow_up_date, row?.followup_date, row?.next_follow_up_at, row?.follow_up_at, row?.claimed_at, row?.in_progress_date));
  const historySource = [row?.history_followup, row?.follow_up_history, row?.followup_history, row?.history, row?.attempts].find(Array.isArray) ?? [];
  const followUpHistory = historySource.map((item, historyIndex) => {
    const historyAdmin = item?.admin ?? item?.pic ?? item?.created_by ?? {};
    const historyDate = firstValue(item?.progress_date, item?.follow_up_date, item?.followup_date, item?.created_at, item?.date);
    return {
      id: firstValue(item?.id, item?.followup_id, `${historyIndex + 1}`),
      number: firstValue(item?.followup_number, item?.follow_up_number, item?.attempt_number, item?.sequence, historyIndex + 1),
      adminId: firstValue(item?.admin_id, item?.pic_id, item?.created_by_id, historyAdmin?.user_id, historyAdmin?.id),
      admin: displayValue(item?.admin_name, item?.pic_name, item?.created_by_name, historyAdmin?.name, historyAdmin?.full_name, historyAdmin?.username, typeof historyAdmin === "string" ? historyAdmin : null),
      date: formatDate(historyDate),
      day: formatFollowUpDay(historyDate),
      time: formatFollowUpTime(historyDate),
      note: firstValue(item?.catatan, item?.note, item?.notes) ?? "",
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
  const fallbackStudent = {
    id: studentId,
    name: displayValue(row?.student_name, row?.siswa_name, student?.name, student?.full_name, typeof student === "string" ? student : null),
    phone: displayValue(row?.phone, row?.phone_number, row?.whatsapp, row?.whatsapp_number, student?.phone, student?.phone_number),
  };
  const studentDetails = students.length
    ? students.map((item) => ({
      id: firstValue(item?.student_id, item?.id),
      name: displayValue(item?.student_name, item?.name, item?.full_name),
      phone: displayValue(item?.student_phone, item?.phone, item?.phone_number, item?.whatsapp, item?.whatsapp_number),
    }))
    : [fallbackStudent];

  return {
    ...row,
    id: firstValue(row?.id, row?.followup_id, `${orderId ?? "order"}-${studentId ?? index}`),
    orderId,
    studentId,
    adminId,
    admin: adminName,
    coach: displayValue(row?.trainer_nickname, row?.trainer_name, row?.coach_name, trainer?.nickname, trainer?.name, trainer?.full_name, typeof trainer === "string" ? trainer : null),
    students: studentDetails,
    student: studentDetails.map((item) => item.name).join(", "),
    day: displayValue(row?.day, row?.schedule_day, row?.hari, schedule?.day, schedule?.hari),
    time: String(displayValue(row?.time, row?.schedule_time, row?.jam, schedule?.time, schedule?.jam)).replace(":", ".").slice(0, 5),
    followUp: followUpCount,
    followUpStage,
    followUpHistory: followUpHistory.length ? followUpHistory : Number(followUpCount) > 0 ? [{ id: "current", number: followUpCount, adminId, admin: adminName, date: followUpDate }] : [],
    lastMeet: formatDate(firstValue(row?.latest_meet, row?.last_meeting, row?.last_meet, row?.last_session_at, row?.last_schedule_date, row?.in_progress_date, row?.completed_at)),
    followUpDate,
    note: firstValue(row?.note, row?.notes, row?.rejection_note, row?.reject_note, row?.catatan) ?? "",
    status: normalizeStatus(row, fallbackStatus),
    phone: studentDetails.map((item) => item.phone).join(", "),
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
  "Terjadi kesalahan saat memproses Follow Up.",
);

const FollowUpHistory = ({ entries }) => entries.length ? (
  <div className="mx-auto divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 text-left dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800/50">
    {entries.map((item) => (
      <div key={item.id} className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-3 py-2.5">
        <span className={`${item.note ? "row-span-4" : "row-span-3"} inline-flex h-7 min-w-[2.25rem] items-center justify-center rounded-md bg-primary-500/10 px-2 text-xs font-bold text-primary-600 dark:text-primary-300`}>
          FU-{item.number}
        </span>
        <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">{item.admin}</span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{item.date}</span>
        <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <Icon icon="heroicons-outline:clock" width={12} />
          {item.day}, {item.time}
        </span>
        {item.note && <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-left text-[11px] italic leading-4 text-slate-500 dark:text-slate-400">{item.note}</span>}
      </div>
    ))}
  </div>
) : <span className="text-sm italic text-slate-400">Belum ada history</span>;

const AutoFollowUp = () => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [query, setQuery] = useState("");
  const [selectedRow, setSelectedRow] = useState(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [processingIds, setProcessingIds] = useState({});
  const [adminNames, setAdminNames] = useState({});
  const [localNotes, setLocalNotes] = useState({});
  const selectedStatus = STATUSES[selectedIndex];
  const {
    dataByStatus,
    countsByStatus,
    loadingByStatus,
    refresh,
  } = useAutoFollowUpSocket({ page: pageIndex + 1, pageSize });
  const socketData = dataByStatus[selectedStatus.dataKey] ?? [];
  const isLoading = Boolean(loadingByStatus[selectedStatus.dataKey]);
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
      const payloadHistoryAdmin = String(item.admin ?? "").trim();
      if (payloadHistoryAdmin && payloadHistoryAdmin !== "-" && !UUID_PATTERN.test(payloadHistoryAdmin)) return item;
      return { ...item, admin: UUID_PATTERN.test(historyAdminKey) ? adminNames[historyAdminKey] ?? "Nama admin tidak tersedia" : item.admin };
    });
    const rowWithLocalData = { ...row, followUpHistory: resolvedHistory, note: localNotes[row.id] ?? row.note };
    const payloadAdminName = String(row.admin ?? "").trim();
    if (payloadAdminName && payloadAdminName !== "-" && !UUID_PATTERN.test(payloadAdminName)) return rowWithLocalData;
    if (!UUID_PATTERN.test(adminKey)) return rowWithLocalData;
    return {
      ...rowWithLocalData,
      admin: adminNames[adminKey] ?? "Nama admin tidak tersedia",
    };
  }), [adminNames, localNotes, socketData]);
  const activeStatus = selectedStatus.rowStatus;

  const counts = useMemo(() => Object.fromEntries(
    STATUSES.map(({ key, dataKey }) => [
      key,
      Number(countsByStatus[dataKey] ?? dataByStatus[dataKey]?.length ?? 0),
    ]),
  ), [countsByStatus, dataByStatus]);

  const followupCount = counts.followup1 + counts.followup2 + counts.followup3;
  const totalCount = counts.waiting + followupCount + counts.hold + counts.renewed + counts.rejected;
  const activeCount = counts[selectedStatus.key] ?? 0;
  const pageCount = Math.ceil(activeCount / pageSize);

  const handleTabChange = useCallback((index) => {
    setSelectedIndex(index);
    setPageIndex(0);
  }, []);

  const handlePageChange = useCallback((page) => {
    setPageIndex(Math.max(0, Math.min(page, Math.max(0, pageCount - 1))));
  }, [pageCount]);

  const handlePageSizeChange = useCallback((size) => {
    setPageSize(size);
    setPageIndex(0);
  }, []);

  const handleSearch = useCallback((value) => {
    setQuery(value);
    setPageIndex(0);
  }, []);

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
      value: followupCount,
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
    const activeFollowUpStage = activeStatus === "followup"
      ? Number(selectedStatus.key.replace("followup", ""))
      : null;
    return rows.filter(
      (row) => row.status === activeStatus
        && (!activeFollowUpStage || row.followUpStage === activeFollowUpStage)
        && (!keyword || [row.admin, row.coach, row.student, row.day].some((value) => String(value ?? "").toLowerCase().includes(keyword))),
    );
  }, [activeStatus, query, rows, selectedStatus.key]);

  const runMutation = useCallback(async (row, action, successMessage, { toast = false } = {}) => {
    if (!row.orderId) {
      await Swal.fire("Data belum lengkap", "ID order tidak ditemukan pada data follow up. Silakan muat ulang halaman atau hubungi tim backend.", "warning");
      return;
    }

    const processingKey = String(row.orderId);
    setProcessingIds((current) => ({ ...current, [processingKey]: true }));
    if (!toast) {
      Swal.fire({
        title: "Sedang memproses",
        text: "Mohon tunggu, permintaan Anda sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading(),
      });
    }
    try {
      await action(row.orderId);
      await Swal.fire({
        icon: "success",
        title: "Berhasil",
        text: successMessage,
        timer: 1500,
        showConfirmButton: false,
        ...(toast ? { toast: true, position: "top-end" } : {}),
      });
      refresh();
      return true;
    } catch (mutationError) {
      console.error("Follow Up mutation failed:", mutationError);
      await Swal.fire("Gagal", String(getErrorMessage(mutationError)), "error");
      return false;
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

  const handleCopyPhone = useCallback(async (phone) => {
    try {
      await navigator.clipboard.writeText(String(phone));
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Nomor WhatsApp disalin",
        showConfirmButton: false,
        timer: 1600,
        timerProgressBar: true,
      });
    } catch (copyError) {
      console.error("Failed to copy WhatsApp number:", copyError);
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "error",
        title: "Nomor gagal disalin",
        showConfirmButton: false,
        timer: 2200,
        timerProgressBar: true,
      });
    }
  }, []);

  const handleCopyStudentName = useCallback(async (name) => {
    try {
      await navigator.clipboard.writeText(String(name));
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Nama siswa disalin",
        showConfirmButton: false,
        timer: 1600,
        timerProgressBar: true,
      });
    } catch (copyError) {
      console.error("Failed to copy student name:", copyError);
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "error",
        title: "Nama siswa gagal disalin",
        showConfirmButton: false,
        timer: 2200,
        timerProgressBar: true,
      });
    }
  }, []);

  const handleRecordFollowUp = useCallback(async (row) => {
    const followUpTotal = Math.max(Number(row.followUp) || 0, row.followUpHistory?.length ?? 0);
    if (followUpTotal >= 3) return;
    await runMutation(
      row,
      recordAutoFollowUpAttempt,
      `Follow up ke-${followUpTotal + 1} berhasil dicatat.`,
      { toast: true },
    );
  }, [runMutation]);

  const handleHold = useCallback(async (row) => {
    const noteResult = await Swal.fire({
      icon: "question",
      title: "Catatan penundaan",
      input: "textarea",
      inputLabel: "Catatan penundaan (opsional)",
      inputPlaceholder: "Contoh: Siswa meminta dihubungi kembali minggu depan.",
      inputValue: row.note ?? "",
      inputAttributes: { ...NOTE_INPUT_ATTRIBUTES, "aria-label": `Catatan penundaan ${row.student}` },
      showCancelButton: true,
      confirmButtonText: "Lanjutkan",
      cancelButtonText: "Batal",
      confirmButtonColor: "#f59e0b",
      inputValidator: validateNoteLength,
      didOpen: createNoteCounter("Catatan penundaan (opsional)"),
    });
    if (!noteResult.isConfirmed) return;

    const note = noteResult.value?.trim() ?? "";
    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Konfirmasi penundaan",
      text: `Pindahkan follow up ${row.student} ke Menunggu Keputusan?`,
      showCancelButton: true,
      confirmButtonText: "Ya, tunda",
      cancelButtonText: "Batal",
      confirmButtonColor: "#f59e0b",
    });
    if (!confirmation.isConfirmed) return;

    const isHeld = await runMutation(
      row,
      async (orderId) => {
        if (note) await saveAutoFollowUpNote(orderId, note);
        await holdAutoFollowUp(orderId);
      },
      "Follow up berhasil ditunda.",
    );
    if (isHeld && note) setLocalNotes((current) => ({ ...current, [row.id]: note }));
  }, [runMutation]);

  const handleResume = useCallback(async (row) => {
    await runMutation(row, claimAutoFollowUp, "Follow up berhasil dilanjutkan.");
  }, [runMutation]);

  const handleEditNote = useCallback(async (row) => {
    const result = await Swal.fire({
      title: row.note ? "Edit catatan" : "Tambah catatan",
      input: "textarea",
      inputLabel: "Catatan penolakan",
      inputPlaceholder: "Tambahkan catatan penolakan...",
      inputValue: row.note ?? "",
      inputAttributes: { ...NOTE_INPUT_ATTRIBUTES, "aria-label": `Catatan penolakan ${row.student}` },
      showCancelButton: true,
      confirmButtonText: "Simpan",
      cancelButtonText: "Batal",
      confirmButtonColor: "#0f172a",
      inputValidator: (value) => !value?.trim() ? "Catatan wajib diisi." : validateNoteLength(value),
      didOpen: createNoteCounter("Catatan penolakan"),
    });
    if (!result.isConfirmed) return;
    const note = result.value.trim();
    const isSaved = await runMutation(row, (orderId) => saveAutoFollowUpNote(orderId, note), "Catatan berhasil disimpan.");
    if (isSaved) setLocalNotes((current) => ({ ...current, [row.id]: note }));
  }, [runMutation]);

  const handleComplete = useCallback(async (row, isRenew) => {
    let rejectionNote = "";
    if (!isRenew) {
      const noteResult = await Swal.fire({
        icon: "warning",
        title: "Catatan penolakan",
        input: "textarea",
        inputLabel: "Catatan (opsional)",
        inputPlaceholder: "Tulis alasan atau catatan penolakan...",
        inputAttributes: { ...NOTE_INPUT_ATTRIBUTES, "aria-label": "Catatan penolakan" },
        showCancelButton: true,
        confirmButtonText: "Lanjutkan",
        cancelButtonText: "Batal",
        inputValidator: validateNoteLength,
        didOpen: createNoteCounter("Catatan (opsional)"),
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

    const isCompleted = await runMutation(
      row,
      async (orderId) => {
        if (!isRenew) await saveAutoFollowUpNote(orderId, rejectionNote);
        await completeAutoFollowUp(orderId, isRenew);
      },
      isRenew ? "Follow up selesai sebagai perpanjangan." : "Follow up selesai sebagai penolakan.",
    );
    if (isCompleted && !isRenew) setLocalNotes((current) => ({ ...current, [row.id]: rejectionNote }));
  }, [runMutation]);

  const columns = useMemo(() => [
    ...(activeStatus !== "waiting" ? [{
      Header: "Admin",
      accessor: "admin",
      minWidth: 130,
    }] : []),
    { Header: "Pelatih", accessor: "coach", minWidth: 120 },
    {
      Header: "Siswa",
      accessor: "student",
      minWidth: activeStatus === "waiting" ? 180 : 240,
      Cell: ({ row, cell }) => activeStatus === "waiting" ? (
        row.original.students.length > 1 ? (
          <ol className="mx-auto w-fit min-w-[140px] space-y-1.5 text-left">
            {row.original.students.map((student, studentIndex) => (
              <li key={student.id ?? `${student.name}-${studentIndex}`} className="grid grid-cols-[1.25rem_minmax(0,1fr)_1.75rem] items-center gap-1.5 font-medium text-slate-900 dark:text-white">
                <span className="text-right text-slate-500 dark:text-slate-400">{studentIndex + 1}.</span>
                <span className="break-words [overflow-wrap:anywhere]">{student.name}</span>
                <Tooltip placement="top" arrow content="Salin">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleCopyStudentName(student.name);
                    }}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-primary-50 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:hover:bg-primary-500/10 dark:hover:text-primary-300"
                    aria-label={`Salin nama ${student.name}`}
                  >
                    <Icon icon="heroicons-outline:clipboard-document" width={14} />
                  </button>
                </Tooltip>
              </li>
            ))}
          </ol>
        ) : <div className="mx-auto grid w-fit max-w-full grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-1.5 text-left">
          <span className="break-words font-medium text-slate-900 [overflow-wrap:anywhere] dark:text-white">{cell.value}</span>
          <Tooltip placement="top" arrow content="Salin">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                handleCopyStudentName(row.original.students[0]?.name ?? cell.value);
              }}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-primary-50 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:hover:bg-primary-500/10 dark:hover:text-primary-300"
              aria-label={`Salin nama ${cell.value}`}
            >
              <Icon icon="heroicons-outline:clipboard-document" width={14} />
            </button>
          </Tooltip>
        </div>
      ) : (
        <div className="mx-auto w-full min-w-[220px] max-w-[300px] divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white text-left shadow-sm dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800/60">
          {row.original.students.map((student, studentIndex) => {
            const whatsappUrl = student.phone !== "-" ? getWhatsAppUrl(student.phone) : null;
            const hasMultipleStudents = row.original.students.length > 1;
            return <div key={student.id ?? `${student.name}-${studentIndex}`} className={`px-3 py-2.5 ${hasMultipleStudents ? "grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2" : ""}`}>
              {hasMultipleStudents && <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary-500/10 text-xs font-bold text-primary-600 dark:bg-primary-500/20 dark:text-primary-300">
                {studentIndex + 1}
              </span>}
              <div className="min-w-0">
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-1.5">
                  <div className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-900 [overflow-wrap:anywhere] dark:text-white" title={student.name}>
                    {student.name}
                  </div>
                  <div className="h-7 w-7">
                    <Tooltip placement="top" arrow content="Salin">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleCopyStudentName(student.name);
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-primary-50 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:hover:bg-primary-500/10 dark:hover:text-primary-300"
                        aria-label={`Salin nama ${student.name}`}
                      >
                        <Icon icon="heroicons-outline:clipboard-document" width={14} />
                      </button>
                    </Tooltip>
                  </div>
                </div>
                <div className="mt-1 grid min-w-0 grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Icon icon="logos:whatsapp-icon" width={15} className="shrink-0" />
                    {whatsappUrl ? <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(event) => event.stopPropagation()}
                      className="min-w-0 truncate text-xs font-medium text-emerald-600 transition hover:text-emerald-700 hover:underline dark:text-emerald-400 dark:hover:text-emerald-300"
                      title={`Hubungi ${student.name} melalui WhatsApp`}
                    >
                      {student.phone}
                    </a> : <span className="min-w-0 truncate text-xs italic text-slate-400">Nomor belum tersedia</span>}
                  </div>
                  {whatsappUrl ? <div className="h-7 w-7">
                      <Tooltip placement="top" arrow content="Salin">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleCopyPhone(student.phone);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-300"
                          aria-label={`Salin nomor WhatsApp ${student.name}`}
                        >
                          <Icon icon="heroicons-outline:clipboard-document" width={14} />
                        </button>
                      </Tooltip>
                    </div> : <span aria-hidden="true" />}
                </div>
              </div>
            </div>;
          })}
        </div>
      ),
    },
    {
      Header: "Jadwal",
      accessor: "schedule",
      minWidth: 120,
      Cell: ({ row }) => (
        <div className="space-y-0.5">
          <div className="font-medium text-slate-700 dark:text-slate-200">{row.original.day}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{row.original.time} WIB</div>
        </div>
      ),
    },
    ...(activeStatus !== "waiting" && selectedStatus.key !== "followup1" ? [{
      Header: "History Follow Up",
      accessor: "followUpHistory",
      minWidth: 260,
      Cell: ({ cell }) => <FollowUpHistory entries={cell.value} />,
    }] : []),
    { Header: "Terakhir Latihan", accessor: "lastMeet", minWidth: 140 },
    ...(activeStatus === "followup" ? [{ Header: "Tanggal Follow Up", accessor: "followUpDate", minWidth: 140 }] : []),
    ...(["hold", "rejected"].includes(activeStatus) ? [{
      Header: "Catatan",
      accessor: "note",
      minWidth: 240,
      Cell: ({ row }) => (
        <div className="w-full min-w-[240px] space-y-2 text-left">
          <p className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-5 ${row.original.note ? "text-slate-600 dark:text-slate-300" : "italic text-slate-400"}`}>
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
        const processingKey = String(data.orderId);
        const isProcessing = Boolean(processingIds[processingKey]);
        const followUpTotal = Math.max(Number(data.followUp) || 0, data.followUpHistory?.length ?? 0);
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
            {
              name: followUpTotal >= 3 ? "Batas Follow Up Tercapai" : "Follow Up",
              icon: "heroicons-outline:chat-bubble-left-right",
              onClick: () => handleRecordFollowUp(data),
              disabled: isProcessing || followUpTotal >= 3,
              isLoading: isProcessing,
              className: "shadow-sm transition-colors bg-sky-500/15 text-sky-600 hover:bg-sky-500 hover:text-white dark:bg-sky-500/20 dark:text-sky-200",
            },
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
              icon: "heroicons-outline:arrow-path",
              onClick: () => handleResume(data),
              disabled: isProcessing,
              isLoading: isProcessing,
              className: "shadow-sm transition-colors bg-info-500/15 text-info-600 hover:bg-info-500 hover:text-white dark:bg-info-500/20 dark:text-info-200",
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
        };
        const actions = actionsByStatus[data.status] ?? [];

        if (data.status === "followup") {
          const [primaryAction, ...secondaryActions] = actions;
          return <div className="mx-auto w-28 space-y-1.5">
            <button
              type="button"
              disabled={primaryAction.disabled}
              onClick={(event) => {
                event.stopPropagation();
                if (!primaryAction.disabled) primaryAction.onClick();
              }}
              className={`inline-flex h-10 w-full items-center justify-center gap-1 rounded-xl border border-sky-200/70 px-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 disabled:cursor-not-allowed disabled:opacity-50 dark:border-sky-500/30 ${primaryAction.className}`}
              title={primaryAction.name}
            >
              <Icon icon={primaryAction.icon} width={17} className={primaryAction.isLoading ? "animate-spin" : ""} />
              <span>{followUpTotal >= 3 ? "Maksimal 3x" : "Follow Up"}</span>
            </button>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200/70 bg-slate-50/70 p-1 dark:border-slate-700/70 dark:bg-slate-800/50">
              {secondaryActions.map((action) => <div key={action.name} className="flex justify-center">
                <TableAction action={action} row={row} />
              </div>)}
            </div>
          </div>;
        }

        return <div className={`mx-auto grid w-fit gap-2 ${actions.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {actions.map((action) => <TableAction key={action.name} action={action} row={row} />)}
        </div>;
      },
    },
  ], [activeStatus, handleClaim, handleComplete, handleCopyPhone, handleCopyStudentName, handleDetail, handleEditNote, handleHold, handleRecordFollowUp, handleResume, processingIds, selectedStatus.key]);

  const hasLoadedActiveStatus = Object.prototype.hasOwnProperty.call(dataByStatus, selectedStatus.dataKey);
  if (isLoading && !hasLoadedActiveStatus) return <Loading />;

  return <div className="grid grid-cols-1 justify-end">
    <Card title="Follow Up">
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

      <Search searchValue={query} handleSearch={handleSearch} placeholder="Pencarian" />

      <Tab.Group selectedIndex={selectedIndex} onChange={handleTabChange}>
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
            <div className="relative min-h-[12rem]" aria-busy={isLoading}>
              {isLoading && <div className="absolute inset-0 z-20 flex items-center justify-center rounded-lg bg-white/70 p-4 backdrop-blur-[1px] dark:bg-slate-900/70">
                <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-primary-200 bg-white px-4 py-2 text-sm font-semibold text-primary-600 shadow-lg dark:border-primary-500/40 dark:bg-slate-800 dark:text-primary-300">
                  <Icon icon="heroicons-outline:arrow-path" width={18} className="shrink-0 animate-spin" />
                  <span className="truncate">Memuat halaman...</span>
                </div>
              </div>}
              <div className={isLoading ? "pointer-events-none opacity-60 transition-opacity" : "transition-opacity"}>
                <Table
                  tableId={`follow-up-${status.key}`}
                  listData={{ count: visibleRows.length, results: visibleRows }}
                  listColumn={columns}
                  isAction={false}
                  isPagination={false}
                  bodyCellAlign="center"
                  actionColumnClass="min-w-[10rem]"
                  autoColumnMaxWidth={280}
                  responsiveColumnMinWidth={100}
                  tightHorizontalSpacing
                />
              </div>
            </div>
            <div className="mt-4 text-sm text-slate-500 dark:text-slate-400">Menampilkan {visibleRows.length} dari {activeCount} data</div>
          </Tab.Panel>)}
        </Tab.Panels>
        <PaginationComponent
          pageSize={pageSize}
          pageIndex={pageIndex}
          pageCount={pageCount}
          canPreviousPage={pageIndex > 0}
          canNextPage={pageIndex < pageCount - 1}
          gotoPage={handlePageChange}
          previousPage={() => handlePageChange(pageIndex - 1)}
          nextPage={() => handlePageChange(pageIndex + 1)}
          setPageSize={handlePageSizeChange}
        />
      </Tab.Group>
    </Card>

    <Modal activeModal={Boolean(selectedRow)} onClose={() => setSelectedRow(null)} title="Detail Follow Up" centered className="max-w-lg">
      {selectedRow && <div className="space-y-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {[
            ["Siswa", selectedRow.student], ["Paket", selectedRow.package], ["Admin", selectedRow.admin], ["Pelatih", selectedRow.coach],
            ["Nomor WhatsApp", selectedRow.phone], ["Jadwal", `${selectedRow.day}, ${selectedRow.time} WIB`],
            ["Terakhir Latihan", selectedRow.lastMeet],
          ].map(([label, value]) => <div key={label}>
            <div className="mb-1 text-xs text-slate-400">{label}</div>
            {label === "Nomor WhatsApp" ? <div className="flex items-center gap-2">
              <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{value}</div>
              <Tooltip placement="top" arrow content="Salin">
                <button
                  type="button"
                  onClick={() => handleCopyPhone(value)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-primary-300 hover:bg-primary-50 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  aria-label="Salin nomor WhatsApp"
                >
                  <Icon icon="heroicons-outline:clipboard-document" width={16} />
                </button>
              </Tooltip>
            </div> : <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{value}</div>}
          </div>)}
        </div>
        {selectedRow.status !== "waiting" && <section aria-labelledby="follow-up-detail-history">
          <h3 id="follow-up-detail-history" className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">History Follow Up</h3>
          <FollowUpHistory entries={selectedRow.followUpHistory} />
        </section>}
        <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-700">
          <button type="button" onClick={() => setSelectedRow(null)} className="btn btn-dark">Tutup</button>
        </div>
      </div>}
    </Modal>
  </div>;
};

export default AutoFollowUp;

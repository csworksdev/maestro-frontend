import { useFeatureActions } from "@/utils/useFeatureActions";
import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import { showToast } from "@/utils/showToast";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import FilterSidebar from "@/components/ui/FilterSidebar";
import Table from "@/components/globals/table/table";
import TableAction from "@/components/globals/table/tableAction";
import PaginationComponent from "@/components/globals/table/pagination";
import Search from "@/components/globals/table/search";
import SkeletionTable from "@/components/skeleton/Table";
import CareerErrorState from "@/pages/karir/components/CareerErrorState";
import getErrorMessage from "@/utils/careerErrorMessage";
import { resolveProductionMediaUrl } from "@/utils/mediaUrl";
import {
  getBranches,
  createCareerApplicationTrainersBulk,
  exportCareerApplications,
  getCareerApplications,
  getCareerApplicationFormOptions,
  getCareerJobs,
  getDepartments,
  processCareerApplicationStage,
  startCareerApplications,
} from "@/axios/career/jobs";
import "./rekruitmen.css";

const getPaginatedResults = (payload) => {
  if (Array.isArray(payload)) {
    return { count: payload.length, results: payload };
  }

  if (Array.isArray(payload?.results)) {
    return {
      count: payload.count ?? payload.results.length,
      results: payload.results,
    };
  }

  if (Array.isArray(payload?.data)) {
    return {
      count: payload.count ?? payload.data.length,
      results: payload.data,
    };
  }

  return { count: 0, results: [] };
};

const normalizeValue = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

const getSafeFailureMessage = (message, fallback = "Tidak dapat diproses.") =>
  getErrorMessage({ response: { data: { message } } }, fallback);

const toBoolean = (value) =>
  value === true ||
  value === 1 ||
  ["true", "1", "yes"].includes(normalizeValue(value));

const isAcceptedApplication = (application) =>
  [application?.status, application?.statusDisplay].some((value) =>
    ["accepted", "diterima"].includes(normalizeValue(value)),
  );

const isTrainerApplication = (application) =>
  isAcceptedApplication(application) && application?.isTrainer === true;

const isRejectedApplication = (application) =>
  [application?.status, application?.statusDisplay].some((value) =>
    ["rejected", "ditolak", "failed", "not_passed", "declined"].includes(
      normalizeValue(value),
    ),
  );

const isRejectableApplication = (application) =>
  !isAcceptedApplication(application) && !isRejectedApplication(application);

const getWhatsappHref = (phoneNumber) => {
  const digits = String(phoneNumber || "").replace(/\D/g, "");

  if (!digits) {
    return "";
  }

  if (digits.startsWith("0")) {
    return `https://wa.me/62${digits.slice(1)}`;
  }

  if (digits.startsWith("62")) {
    return `https://wa.me/${digits}`;
  }

  return `https://wa.me/${digits}`;
};

const isSafeDocumentLink = (value) => {
  const link = String(value || "").trim();
  return Boolean(link) && !/^(?:javascript|data):/i.test(link);
};

const EducationDetails = ({ application, compact = false }) => {
  const level = application?.educationLevelDisplay || "-";
  const status = application?.educationStatusDisplay || "-";
  const university = application?.educationUniversity || "-";
  const major = application?.educationMajor || "-";
  const normalizedStatus = normalizeValue(
    application?.educationStatus || application?.educationStatusDisplay,
  );
  const statusClassName = ["graduated", "lulusan", "lulus"].includes(
    normalizedStatus,
  )
    ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30"
    : [
          "student",
          "siswa",
          "mahasiswa",
          "masih sekolah",
          "masih kuliah",
        ].includes(normalizedStatus)
      ? "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30"
      : "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-700/60 dark:text-slate-300 dark:ring-slate-600";

  return (
    <div
      className={`min-w-0 break-words ${
        compact ? "space-y-0.5" : "space-y-1 text-xs"
      }`}
    >
      <div className="font-semibold text-slate-800 dark:text-slate-100">
        {level}
      </div>
      <div className="text-slate-600 dark:text-slate-300">{university}</div>
      <div className="text-slate-500 dark:text-slate-400">{major}</div>
      <span
        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${statusClassName}`}
      >
        {status}
      </span>
    </div>
  );
};

const getExportFilename = (response) => {
  const disposition = response?.headers?.["content-disposition"] || "";
  const encodedFilename = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const regularFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());

  try {
    return decodeURIComponent(encodedFilename || regularFilename || "") ||
      `rekruitmen-${date}.xlsx`;
  } catch {
    return regularFilename || `rekruitmen-${date}.xlsx`;
  }
};

const downloadRecruitmentExcel = (response) => {
  const blob =
    response.data instanceof Blob
      ? response.data
      : new Blob([response.data], {
          type: response.headers?.["content-type"] ||
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = getExportFilename(response);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const optionFromDepartment = (department) => ({
  value: department.department_id,
  label: department.name,
});

const optionFromBranch = (branch) => ({
  value: branch.branch_id || branch.id,
  label: branch.name || branch.branch_name,
});

const optionFromJob = (job) => ({
  value: job.job_id || job.id,
  label: job.title,
  department:
    typeof job.department === "object"
      ? job.department.department_id || job.department.id
      : job.department,
  departmentName: job.department_name || job.department?.name,
  branch:
    job.branch_id ||
    (typeof job.branch === "object"
      ? job.branch.branch_id || job.branch.id
      : job.branch),
  branchName:
    job.branch_name ||
    (typeof job.branch === "object"
      ? job.branch.name || job.branch.branch_name
      : ""),
});

const formatJobWithBranch = (jobTitle, branchName) =>
  [jobTitle, branchName]
    .filter((value) => value && value !== "-")
    .join(" - ") || "-";

const normalizeOptions = (payload, mapper) => {
  const { results } = getPaginatedResults(payload);
  return results.map(mapper).filter((option) => option.value && option.label);
};

const optionFromDisplayFields = (items, valueKey, labelKey) => {
  const seen = new Set();

  return items
    .map((item) => ({
      value: item[valueKey],
      label: item[labelKey] || item[valueKey],
    }))
    .filter((option) => {
      const key = normalizeValue(option.value);
      if (!key || seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });
};

const optionFromApiFields = (items, valueKey, labelKey) =>
  optionFromDisplayFields(
    items.map((item) => {
      const rawValue = item?.[valueKey];
      return {
        value: typeof rawValue === "boolean" ? String(rawValue) : rawValue,
        label:
          item?.[labelKey] ||
          (valueKey === "is_working"
            ? toBoolean(rawValue) === true
              ? "Ya"
              : toBoolean(rawValue) === false
                ? "Tidak"
                : ""
            : rawValue),
      };
    }),
    "value",
    "label",
  );

const normalizeFormOptions = (options) => {
  if (!Array.isArray(options)) return [];
  const seen = new Set();
  return options
    .map((option) =>
      typeof option === "string"
        ? { value: option, label: option }
        : {
            value: option?.value ?? "",
            label: option?.label ?? option?.value ?? "",
          },
    )
    .filter((option) => {
      const key = normalizeValue(option.value);
      if (!key || !option.label || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const matchesOption = (
  selectedValue,
  currentValue,
  currentLabel,
  selectedLabel,
) => {
  if (!selectedValue) {
    return true;
  }

  const selectedValueText = normalizeValue(selectedValue);
  const selectedLabelText = normalizeValue(selectedLabel);
  const currentValueText = normalizeValue(currentValue);
  const currentLabelText = normalizeValue(currentLabel);

  return (
    currentValueText === selectedValueText ||
    (!!selectedLabelText && currentLabelText === selectedLabelText)
  );
};

const matchesMultiOption = (selectedValues, currentValue) => {
  if (!selectedValues.length) {
    return true;
  }

  return selectedValues
    .map(normalizeValue)
    .includes(normalizeValue(currentValue));
};

const matchesAnyOption = (selectedValue, options) => {
  if (!selectedValue) {
    return true;
  }

  return options.some(({ value, label, selectedLabel }) =>
    matchesOption(selectedValue, value, label, selectedLabel),
  );
};

const matchesSearch = (search, application) => {
  if (!search) {
    return true;
  }

  const searchText = normalizeValue(search);
  return [
    application.name,
    application.nickname,
    application.email,
    application.phoneNumber,
    application.jobTitle,
    application.departmentName,
    application.branchName,
  ].some((value) => normalizeValue(value).includes(searchText));
};

const badgeToneClass = {
  green:
    "border-emerald-100 bg-emerald-50 text-emerald-600 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300",
  blue: "border-sky-100 bg-sky-50 text-sky-600 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300",
  pink: "border-pink-100 bg-pink-50 text-pink-600 dark:border-pink-500/20 dark:bg-pink-500/10 dark:text-pink-300",
  purple:
    "border-violet-100 bg-violet-50 text-violet-600 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-300",
  orange:
    "border-orange-100 bg-orange-50 text-orange-600 dark:border-orange-500/20 dark:bg-orange-500/10 dark:text-orange-300",
  teal: "border-teal-100 bg-teal-50 text-teal-600 dark:border-teal-500/20 dark:bg-teal-500/10 dark:text-teal-300",
  red: "border-danger-200 bg-danger-500/10 text-danger-600",
  yellow: "border-warning-200 bg-warning-500/10 text-warning-600",
  slate:
    "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-700 dark:text-slate-200",
};

const genderTone = (gender, genderDisplay) => {
  const values = [gender, genderDisplay]
    .map((value) => normalizeValue(value).replace(/[_-]+/g, " "))
    .filter(Boolean);

  if (
    values.some((value) =>
      ["female", "f", "p", "perempuan", "wanita", "woman"].includes(value),
    )
  ) {
    return "pink";
  }

  if (
    values.some((value) =>
      ["male", "m", "l", "laki laki", "pria", "man"].includes(value),
    )
  ) {
    return "blue";
  }

  return "slate";
};

const contractSystemTone = (contractSystem) => {
  const value = normalizeValue(contractSystem).replace(/[\s-]+/g, "_");

  if (value === "fulltime" || value === "full_time") {
    return "green";
  }

  if (value === "hybrid") {
    return "purple";
  }

  if (value === "freelance") {
    return "orange";
  }

  if (value === "part_time") {
    return "teal";
  }

  if (value === "internship") {
    return "blue";
  }

  return "slate";
};

const statusTone = (status) => {
  const value = normalizeValue(status);

  if (["accepted", "passed", "approved", "hired"].includes(value)) {
    return "green";
  }

  if (["rejected", "failed", "not_passed", "declined"].includes(value)) {
    return "red";
  }

  if (["in_progress", "progress"].includes(value)) {
    return "yellow";
  }

  if (value === "pending") {
    return "orange";
  }

  return "slate";
};

const statusIcon = (status) => {
  const value = normalizeValue(status);

  if (["accepted", "passed", "approved", "hired"].includes(value)) {
    return "heroicons-outline:check-circle";
  }

  if (["rejected", "failed", "not_passed", "declined"].includes(value)) {
    return "heroicons-outline:x-circle";
  }

  if (["pending", "in_progress", "progress"].includes(value)) {
    return "heroicons-outline:clock";
  }

  return "heroicons-outline:minus-circle";
};

const getCurrentApplicationStage = (stages = []) =>
  stages.find((stage) =>
    ["pending", "in_progress", "progress"].includes(
      normalizeValue(stage.status),
    ),
  ) || stages.at(-1);

const getStageId = (stage) => stage?.stage || stage?.stage_id;

const buildStageProcessPayload = (stageId, status) => {
  const payload = { status };

  if (stageId) {
    payload.stage_id = stageId;
  }

  return payload;
};

const Badge = ({ children, tone = "slate", icon }) => (
  <span
    className={`inline-flex w-fit max-w-full flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none ${badgeToneClass[tone]}`}
  >
    {icon ? <Icon icon={icon} width={14} /> : null}
    {children || "-"}
  </span>
);

const FilterSelect = ({ label, value, options, onChange, onOpen }) => (
  <label className="career-recruitment-filter-row">
    <span className="career-recruitment-filter-label text-sm font-semibold text-slate-600 dark:text-slate-300">
      {label}
    </span>
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onPointerDown={onOpen}
      onFocus={onOpen}
      className="h-12 w-full rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm outline-none transition focus:border-primary-400 focus:ring-2 focus:ring-primary-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </label>
);

const FilterDate = ({ label, value, onChange, min, max, onOpen }) => (
  <label className="career-recruitment-filter-row">
    <span className="career-recruitment-filter-label text-sm font-semibold text-slate-600 dark:text-slate-300">
      {label}
    </span>
    <input
      type="date"
      value={value}
      min={min}
      max={max}
      onChange={(event) => onChange(event.target.value)}
      onPointerDown={onOpen}
      onFocus={onOpen}
      className="h-12 w-full rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm outline-none transition focus:border-primary-400 focus:ring-2 focus:ring-primary-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
    />
  </label>
);

const CheckboxGroup = ({
  id,
  title,
  options,
  selectedValues,
  onChange,
  isOpen,
  onToggle,
}) => (
  <div
    className={`career-recruitment-filter-row ${
      isOpen ? "career-recruitment-filter-row-open" : ""
    }`}
  >
    <span className="career-recruitment-filter-label text-sm font-semibold text-slate-600 dark:text-slate-300">
      {title}
    </span>
    <div className="career-recruitment-multiselect min-w-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={`${id}-options`}
        className="flex h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 text-left text-sm font-medium text-slate-700 shadow-sm outline-none transition hover:border-primary-300 focus-visible:border-primary-400 focus-visible:ring-2 focus-visible:ring-primary-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        <span className="truncate">
          {selectedValues.length
            ? `${selectedValues.length} dipilih`
            : `Semua ${title.toLowerCase()}`}
        </span>
        <Icon
          icon="heroicons-outline:chevron-down"
          width={17}
          className={`career-recruitment-multiselect-chevron flex-none ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>
      {isOpen && (
        <div
          id={`${id}-options`}
          className="career-recruitment-multiselect-options mt-2 max-h-60 w-full space-y-1 overflow-y-auto rounded-md border border-slate-200 bg-white p-2 shadow-md dark:border-slate-700 dark:bg-slate-900"
        >
          {options.length ? (
            options.map((option) => {
              const checked = selectedValues.includes(option.value);

              return (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-3 rounded px-2 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange(option.value)}
                    className="h-5 w-5 flex-none rounded border-slate-200 text-primary-500 focus:ring-primary-500 dark:border-slate-700"
                  />
                  <span>{option.label}</span>
                </label>
              );
            })
          ) : (
            <p className="px-2 py-3 text-sm text-slate-400">
              Belum ada pilihan.
            </p>
          )}
        </div>
      )}
    </div>
  </div>
);

const Rekruitmen = () => {
  const grants = useFeatureActions("jobapplication");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [jobFilter, setJobFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [contractSystemFilter, setContractSystemFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [workingFilter, setWorkingFilter] = useState("");
  const [dateFromFilter, setDateFromFilter] = useState("");
  const [dateToFilter, setDateToFilter] = useState("");
  const [genderFilter, setGenderFilter] = useState([]);
  const [maritalStatusFilter, setMaritalStatusFilter] = useState([]);
  const [religionFilter, setReligionFilter] = useState([]);
  const [educationLevelFilter, setEducationLevelFilter] = useState([]);
  const [educationStatusFilter, setEducationStatusFilter] = useState([]);
  const [coachExperienceFilter, setCoachExperienceFilter] = useState([]);
  const [sourceFilter, setSourceFilter] = useState([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [selectedApplicationIds, setSelectedApplicationIds] = useState([]);
  const [selectedApplications, setSelectedApplications] = useState([]);
  const [selectionResetKey, setSelectionResetKey] = useState(0);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [openFilterDropdown, setOpenFilterDropdown] = useState(null);

  const resetToFirstPage = () => {
    setPageIndex(0);
  };

  const departmentsQuery = useQuery({
    queryKey: ["careerDepartments"],
    queryFn: async () => {
      const res = await getDepartments({
        page: 1,
        page_size: 100,
        ordering: "name",
      });
      return normalizeOptions(res.data, optionFromDepartment);
    },
  });

  const jobsOptionsQuery = useQuery({
    queryKey: ["careerJobsOptions"],
    queryFn: async () => {
      const res = await getCareerJobs({
        page: 1,
        page_size: 100,
        ordering: "title",
      });
      return normalizeOptions(res.data, optionFromJob);
    },
  });

  const branchesQuery = useQuery({
    queryKey: ["careerBranches"],
    queryFn: async () => {
      const res = await getBranches({
        page: 1,
        page_size: 100,
        ordering: "name",
      });
      return normalizeOptions(res.data, optionFromBranch);
    },
  });

  const applicationFilterValuesQuery = useQuery({
    queryKey: ["careerApplicationFilterValues"],
    queryFn: async () => {
      const res = await getCareerApplications({ page: 1, page_size: 100 });
      return getPaginatedResults(res?.data).results;
    },
    staleTime: 5 * 60 * 1000,
  });

  const applicationFormOptionsQuery = useQuery({
    queryKey: ["careerApplicationFormOptions"],
    queryFn: async () => {
      const res = await getCareerApplicationFormOptions();
      return res?.data?.data ?? res?.data ?? {};
    },
    staleTime: 30 * 60 * 1000,
  });

  const departmentOptions = departmentsQuery.data ?? [];
  const jobOptions = jobsOptionsQuery.data ?? [];
  const branchOptions = branchesQuery.data ?? [];

  const filteredJobOptions = useMemo(() => {
    if (!departmentFilter) {
      return jobOptions;
    }

    const selectedDepartment = departmentOptions.find(
      (option) => option.value === departmentFilter,
    );

    return jobOptions.filter((job) =>
      matchesOption(
        departmentFilter,
        job.department,
        job.departmentName,
        selectedDepartment?.label,
      ),
    );
  }, [departmentFilter, departmentOptions, jobOptions]);

  const departmentLookup = useMemo(
    () =>
      departmentOptions.reduce((acc, item) => {
        acc[item.value] = item.label;
        return acc;
      }, {}),
    [departmentOptions],
  );

  const jobLookup = useMemo(
    () =>
      jobOptions.reduce((acc, item) => {
        acc[item.value] = item.label;
        return acc;
      }, {}),
    [jobOptions],
  );

  const branchLookup = useMemo(
    () =>
      branchOptions.reduce((acc, item) => {
        acc[item.value] = item.label;
        return acc;
      }, {}),
    [branchOptions],
  );

  const activeFilterCount = [
    departmentFilter,
    jobFilter,
    contractSystemFilter,
    statusFilter,
    workingFilter,
    dateFromFilter,
    dateToFilter,
    ...genderFilter,
    ...maritalStatusFilter,
    ...religionFilter,
    ...educationLevelFilter,
    ...educationStatusFilter,
    ...coachExperienceFilter,
    ...sourceFilter,
  ].filter(Boolean).length;

  const applicationsQuery = useQuery({
    queryKey: [
      "careerApplications",
      {
        pageIndex,
        pageSize,
        searchQuery,
        departmentFilter,
        jobFilter,
        branchFilter,
        contractSystemFilter,
        statusFilter,
        workingFilter,
        dateFromFilter,
        dateToFilter,
        genderFilter,
        maritalStatusFilter,
        religionFilter,
        educationLevelFilter,
        educationStatusFilter,
        coachExperienceFilter,
        sourceFilter,
      },
    ],
    queryFn: async () => {
      const params = {
        page: pageIndex + 1,
        page_size: pageSize,
      };

      if (searchQuery) params.search = searchQuery;
      if (departmentFilter) params.filter_department_id = departmentFilter;
      if (jobFilter) params.filter_job_id = jobFilter;
      if (branchFilter) params.filter_branch_id = branchFilter;
      if (contractSystemFilter)
        params.filter_contract_system = contractSystemFilter;
      if (statusFilter) params.filter_status = statusFilter;
      if (workingFilter) params.filter_is_working = workingFilter;
      if (dateFromFilter) params.filter_date_from = dateFromFilter;
      if (dateToFilter) params.filter_date_to = dateToFilter;
      if (genderFilter.length) params.filter_gender = genderFilter.join(",");
      if (maritalStatusFilter.length)
        params.filter_marital_status = maritalStatusFilter.join(",");
      if (religionFilter.length)
        params.filter_religion = religionFilter.join(",");
      if (educationLevelFilter.length)
        params.filter_education_level = educationLevelFilter.join(",");
      if (educationStatusFilter.length)
        params.filter_education_status = educationStatusFilter.join(",");
      if (coachExperienceFilter.length)
        params.filter_coach_experience = coachExperienceFilter.join(",");
      if (sourceFilter.length) params.filter_source = sourceFilter.join(",");

      const res = await getCareerApplications(params);
      return getPaginatedResults(res.data);
    },
    keepPreviousData: true,
  });

  const mappedApplications = useMemo(() => {
    const payload = applicationsQuery.data ?? { count: 0, results: [] };

    return payload.results.map((application) => {
      const latestStage = getCurrentApplicationStage(application.stages || []);
      const jobTitle = application.job_title || jobLookup[application.job] || "-";
      const branchName =
        application.branch_name || branchLookup[application.branch] || "-";

      return {
        id: application.application_id,
        jobId: application.job,
        jobTitle,
        jobDisplay: formatJobWithBranch(jobTitle, branchName),
        departmentId: application.department,
        departmentName:
          application.department_name ||
          departmentLookup[application.department] ||
          "-",
        branchId: application.branch,
        branchName,
        name: application.name || "-",
        nickname: application.nickname || "",
        email: application.email || "-",
        phoneNumber: application.phone_number || "-",
        whatsappLink: application.whatsapp_link,
        gender: application.gender,
        genderDisplay: application.gender_display || application.gender || "-",
        maritalStatus: application.marital_status,
        maritalStatusDisplay:
          application.marital_status_display ||
          application.marital_status ||
          "-",
        religion: application.religion,
        religionDisplay:
          application.religion_display || application.religion || "-",
        educationLevel: application.education_level,
        educationLevelDisplay:
          application.education_level_display ||
          application.education_level ||
          "-",
        educationStatus: application.education_status,
        educationStatusDisplay:
          application.education_status_display ||
          application.education_status ||
          "-",
        contractSystem: application.contract_system,
        contractSystemDisplay:
          application.contract_system_display ||
          application.contract_system ||
          "-",
        coachExperience: application.coach_experience,
        coachExperienceDisplay:
          application.coach_experience_display ||
          application.coach_experience ||
          "-",
        source: application.source,
        sourceDisplay: application.source_display || application.source || "-",
        status: application.status,
        statusDisplay: application.status_display || application.status || "-",
        stageName: latestStage?.stage_name || "-",
        stageId: getStageId(latestStage),
        stageStatus: latestStage?.status || application.status,
        stageStatusDisplay:
          latestStage?.status_display || application.status_display || "-",
        educationUniversity: application.education_university,
        educationMajor: application.education_major,
        educationGraduationYear: application.education_graduation_year,
        birthPlace: application.birth_place,
        birthDate: application.birth_date,
        address: application.address,
        domicile: application.domicile,
        bodyHeight: application.body_height,
        bodyWeight: application.body_weight,
        instagram: application.instagram,
        instagramLink: application.instagram_link,
        uploadCv: application.upload_cv,
        uploadSertificates: application.upload_sertificates || [],
        swimmingStylesDisplay: application.swimming_styles_display || [],
        sourceName: application.source_name,
        isWorking: toBoolean(application.is_working),
        isWorkingDisplay:
          toBoolean(application.is_working) === true
            ? "Ya"
            : toBoolean(application.is_working) === false
              ? "Tidak"
              : "-",
        isTrainer: toBoolean(application.is_trainer),
        raw: application,
      };
    });
  }, [applicationsQuery.data, branchLookup, departmentLookup, jobLookup]);

  const backendFilterOptions = useMemo(() => {
    const records = applicationFilterValuesQuery.data ?? [];
    const formOptions = applicationFormOptionsQuery.data ?? {};
    const fromFormOrApplications = (
      formKey,
      apiValueKey,
      apiLabelKey,
      mappedValueKey,
      mappedLabelKey,
    ) => {
      const formValues = normalizeFormOptions(formOptions[formKey]);
      if (formValues.length) return formValues;

      const unfilteredValues = optionFromApiFields(
        records,
        apiValueKey,
        apiLabelKey,
      );
      if (unfilteredValues.length) return unfilteredValues;

      return optionFromDisplayFields(
        mappedApplications,
        mappedValueKey,
        mappedLabelKey,
      );
    };

    return {
      genders: fromFormOrApplications(
        "gender", "gender", "gender_display", "gender", "genderDisplay",
      ),
      maritalStatuses: fromFormOrApplications(
        "marital_status", "marital_status", "marital_status_display", "maritalStatus", "maritalStatusDisplay",
      ),
      religions: fromFormOrApplications(
        "religion", "religion", "religion_display", "religion", "religionDisplay",
      ),
      educationLevels: fromFormOrApplications(
        "education_level", "education_level", "education_level_display", "educationLevel", "educationLevelDisplay",
      ),
      educationStatuses: fromFormOrApplications(
        "education_status", "education_status", "education_status_display", "educationStatus", "educationStatusDisplay",
      ),
      contractSystems: fromFormOrApplications(
        "contract_system", "contract_system", "contract_system_display", "contractSystem", "contractSystemDisplay",
      ),
      statuses: optionFromApiFields(records, "status", "status_display").length
        ? optionFromApiFields(records, "status", "status_display")
        : optionFromDisplayFields(mappedApplications, "status", "statusDisplay"),
      coachExperiences: fromFormOrApplications(
        "coach_experience", "coach_experience", "coach_experience_display", "coachExperience", "coachExperienceDisplay",
      ),
      sources: fromFormOrApplications(
        "job_source", "source", "source_display", "source", "sourceDisplay",
      ),
      working: [
        { value: "true", label: "Ya" },
        { value: "false", label: "Tidak" },
      ],
    };
  }, [
    applicationFilterValuesQuery.data,
    applicationFormOptionsQuery.data,
    mappedApplications,
  ]);

  const combinedJobOptions = useMemo(
    () =>
      filteredJobOptions.map((job) => ({
        ...job,
        label: formatJobWithBranch(
          job.label,
          job.branchName || branchLookup[job.branch],
        ),
      })),
    [branchLookup, filteredJobOptions],
  );

  const listData = useMemo(() => {
    const selectedDepartment = departmentOptions.find(
      (option) => option.value === departmentFilter,
    );
    const selectedJob = jobOptions.find((option) => option.value === jobFilter);
    const selectedBranch = branchOptions.find(
      (option) => option.value === branchFilter,
    );

    const filteredResults = mappedApplications.filter(
      (application) =>
        matchesSearch(searchQuery, application) &&
        matchesOption(
          departmentFilter,
          application.departmentId,
          application.departmentName,
          selectedDepartment?.label,
        ) &&
        matchesOption(
          jobFilter,
          application.jobId,
          application.jobTitle,
          selectedJob?.label,
        ) &&
        matchesOption(
          branchFilter,
          application.branchId,
          application.branchName,
          selectedBranch?.label,
        ) &&
        matchesOption(
          contractSystemFilter,
          application.contractSystem,
          application.contractSystemDisplay,
          backendFilterOptions.contractSystems.find(
            (option) => option.value === contractSystemFilter,
          )?.label,
        ) &&
        matchesOption(
          statusFilter,
          application.status,
          application.statusDisplay,
          backendFilterOptions.statuses.find(
            (option) => option.value === statusFilter,
          )?.label,
        ) &&
        matchesOption(
          workingFilter,
          application.isWorking,
          application.isWorking === true
            ? "Ya"
            : application.isWorking === false
              ? "Tidak"
              : "",
          backendFilterOptions.working.find((option) => option.value === workingFilter)
            ?.label,
        ) &&
        matchesMultiOption(genderFilter, application.gender) &&
        matchesMultiOption(maritalStatusFilter, application.maritalStatus) &&
        matchesMultiOption(religionFilter, application.religion) &&
        matchesMultiOption(educationLevelFilter, application.educationLevel) &&
        matchesMultiOption(
          educationStatusFilter,
          application.educationStatus,
        ) &&
        matchesMultiOption(
          coachExperienceFilter,
          application.coachExperience,
        ) &&
        matchesMultiOption(sourceFilter, application.source),
    );

    const hasClientFilter = activeFilterCount > 0 || Boolean(searchQuery);

    return {
      count: hasClientFilter
        ? filteredResults.length
        : (applicationsQuery.data?.count ?? mappedApplications.length),
      results: hasClientFilter ? filteredResults : mappedApplications,
    };
  }, [
    activeFilterCount,
    applicationsQuery.data?.count,
    statusFilter,
    branchFilter,
    branchOptions,
    backendFilterOptions,
    coachExperienceFilter,
    contractSystemFilter,
    departmentFilter,
    departmentOptions,
    educationLevelFilter,
    educationStatusFilter,
    genderFilter,
    jobFilter,
    jobOptions,
    mappedApplications,
    maritalStatusFilter,
    religionFilter,
    searchQuery,
    sourceFilter,
    workingFilter,
  ]);

  const pageCount = Math.max(1, Math.ceil((listData.count || 0) / pageSize));
  const safePageIndex = Math.min(pageIndex, pageCount - 1);

  const handleSearch = (value = searchInput) => {
    setSearchInput(value);
    setSearchQuery(value);
    resetToFirstPage();
  };

  const handleFilterChange = (setter) => (value) => {
    setter(value);
    resetToFirstPage();
  };

  const handleDepartmentChange = (value) => {
    setDepartmentFilter(value);
    setJobFilter("");
    setBranchFilter("");
    resetToFirstPage();
  };

  const handleJobChange = (value) => {
    const selectedJob = jobOptions.find(
      (option) => String(option.value) === String(value),
    );

    setJobFilter(value);
    setBranchFilter(value ? selectedJob?.branch || "" : "");
    resetToFirstPage();
  };

  const toggleMultiFilter = (setter) => (value) => {
    setter((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
    resetToFirstPage();
  };

  const handleResetFilter = () => {
    setSearchInput("");
    setSearchQuery("");
    setDepartmentFilter("");
    setJobFilter("");
    setBranchFilter("");
    setContractSystemFilter("");
    setStatusFilter("");
    setWorkingFilter("");
    setDateFromFilter("");
    setDateToFilter("");
    setGenderFilter([]);
    setMaritalStatusFilter([]);
    setReligionFilter([]);
    setEducationLevelFilter([]);
    setEducationStatusFilter([]);
    setCoachExperienceFilter([]);
    setSourceFilter([]);
    setOpenFilterDropdown(null);
    resetToFirstPage();
  };

  const closeMultiFilterDropdown = () => setOpenFilterDropdown(null);

  const toggleFilterDropdown = (dropdownId) => {
    setOpenFilterDropdown((current) =>
      current === dropdownId ? null : dropdownId,
    );
  };

  const handleSelectionChange = (selection) => {
    const rows = selection
      .map((item) =>
        typeof item === "string"
          ? listData.results.find((application) => application.id === item)
          : item?.original,
      )
      .filter(Boolean);
    const ids = [
      ...new Set(rows.map((application) => application.id).filter(Boolean)),
    ];

    setSelectedApplicationIds(ids);
    setSelectedApplications(
      ids
        .map((id) => rows.find((application) => application.id === id))
        .filter(Boolean),
    );
  };

  const handleMobileSelection = (application) => {
    const isSelected = selectedApplicationIds.includes(application.id);
    setSelectedApplicationIds((current) =>
      isSelected
        ? current.filter((id) => id !== application.id)
        : [...current, application.id],
    );
    setSelectedApplications((current) =>
      isSelected
        ? current.filter((item) => item.id !== application.id)
        : [...current, application],
    );
  };

  const clearSelection = () => {
    setSelectedApplicationIds([]);
    setSelectedApplications([]);
    setSelectionResetKey((key) => key + 1);
  };

  const startSelectedApplicationsMutation = useMutation({
    mutationFn: async (applications) => {
      const ids = applications
        .map((application) => application.id)
        .filter(Boolean);
      return {
        applications,
        response: await startCareerApplications({ application_ids: ids }),
      };
    },
    onSuccess: ({ applications, response }) => {
      const failed = Array.isArray(response?.data?.failed)
        ? response.data.failed
        : [];

      clearSelection();
      queryClient.invalidateQueries({ queryKey: ["careerApplications"] });

      if (failed.length) {
        const applicationNames = new Map(
          applications.map((application) => [application.id, application.name]),
        );
        const failureDetails = failed
          .map((item) => {
            const name =
              applicationNames.get(item.application_id) || item.application_id;
            return `${name}: ${getSafeFailureMessage(item.message)}`;
          })
          .join("\n");

        showToast(
          failed.length === applications.length
            ? "Tidak dapat diproses"
            : "Sebagian gagal",
          failureDetails,
          "warning",
        );
        return;
      }

      showToast(
        "Berhasil",
        "Pelamar terpilih berhasil dimasukkan ke tahap rekrutmen.",
        "success",
      );
    },
    onError: (error) => {
      const failed = error?.response?.data?.failed;
      if (Array.isArray(failed) && failed.length) {
        showToast(
          "Tidak dapat diproses",
          failed
            .map(
              (item) =>
                `${item.application_id}: ${getSafeFailureMessage(item.message)}`,
            )
            .join("\n"),
          "warning",
        );
        return;
      }

      showToast(
        "Gagal",
        getErrorMessage(error, "Pelamar terpilih gagal diproses."),
        "error",
      );
    },
  });

  const rejectSelectedApplicationsMutation = useMutation({
    mutationFn: async (applications) => {
      const pendingIds = applications
        .filter(
          (application) => normalizeValue(application.status) === "pending",
        )
        .map((application) => application.id)
        .filter(Boolean);

      if (pendingIds.length) {
        await startCareerApplications({ application_ids: pendingIds });
      }

      return Promise.all(
        applications.map((application) =>
          processCareerApplicationStage(
            application.id,
            buildStageProcessPayload(application.stageId, "failed"),
          ),
        ),
      );
    },
    onSuccess: () => {
      clearSelection();
      queryClient.invalidateQueries({ queryKey: ["careerApplications"] });
      showToast("Berhasil", "Pelamar terpilih berhasil ditolak.", "success");
    },
    onError: (error) => {
      showToast(
        "Gagal",
        getErrorMessage(error, "Pelamar terpilih gagal ditolak."),
        "error",
      );
    },
  });

  const createTrainersBulkMutation = useMutation({
    mutationFn: (applications) =>
      createCareerApplicationTrainersBulk({
        application_ids: applications.map((application) => application.id),
      }),
    onSuccess: (response) => {
      const result = response?.data || {};
      const failed = Array.isArray(result.failed) ? result.failed : [];

      clearSelection();
      queryClient.invalidateQueries({ queryKey: ["careerApplications"] });

      if (result.status === "error" || failed.length) {
        const failureMessage = failed.length
          ? failed
              .map(
                (item) =>
                  `${item.application_id}: ${getSafeFailureMessage(item.message, "Gagal dibuat.")}`,
              )
              .join("\n")
          : getSafeFailureMessage(
              result.message,
              "Sebagian pelamar gagal ditambahkan sebagai pelatih.",
            );
        showToast("Tidak dapat diproses", failureMessage, "warning");
        return;
      }

      showToast(
        "Berhasil",
        "Pelamar diterima berhasil ditambahkan sebagai pelatih.",
        "success",
      );
    },
    onError: (error) => {
      showToast(
        "Gagal",
        getErrorMessage(error, "Pelamar gagal ditambahkan sebagai pelatih."),
        "error",
      );
    },
  });

  const exportApplicationsMutation = useMutation({
    mutationFn: async () => {
      const params = { page: 1, page_size: 20 };

      if (searchQuery) params.search = searchQuery;
      if (departmentFilter) params.filter_department_id = departmentFilter;
      if (jobFilter) params.filter_job_id = jobFilter;
      if (branchFilter) params.filter_branch_id = branchFilter;
      if (contractSystemFilter)
        params.filter_contract_system = contractSystemFilter;
      if (statusFilter) params.filter_status = statusFilter;
      if (workingFilter) params.filter_is_working = workingFilter;
      if (dateFromFilter) params.filter_date_from = dateFromFilter;
      if (dateToFilter) params.filter_date_to = dateToFilter;
      if (genderFilter.length) params.filter_gender = genderFilter.join(",");
      if (maritalStatusFilter.length)
        params.filter_marital_status = maritalStatusFilter.join(",");
      if (religionFilter.length)
        params.filter_religion = religionFilter.join(",");
      if (educationLevelFilter.length)
        params.filter_education_level = educationLevelFilter.join(",");
      if (educationStatusFilter.length)
        params.filter_education_status = educationStatusFilter.join(",");
      if (coachExperienceFilter.length)
        params.filter_coach_experience = coachExperienceFilter.join(",");
      if (sourceFilter.length) params.filter_source = sourceFilter.join(",");

      return exportCareerApplications(params);
    },
    onSuccess: (response) => {
      if (!response?.data || response.data.size === 0) {
        showToast(
          "Tidak ada data",
          "File export dari server tidak berisi data.",
          "info",
        );
        return;
      }

      downloadRecruitmentExcel(response);
      showToast(
        "Berhasil",
        "File Excel data pelamar berhasil diunduh.",
        "success",
      );
    },
    onError: (error) => {
      showToast(
        "Gagal",
        getErrorMessage(error, "Data pelamar gagal diekspor."),
        "error",
      );
    },
  });

  const handleExportApplications = () => {
    if (exportApplicationsMutation.isPending) return;

    Swal.fire({
      title: "Export data pelamar?",
      text: activeFilterCount
        ? `File Excel akan berisi data pelamar sesuai ${activeFilterCount} filter yang sedang aktif.`
        : "File Excel akan berisi seluruh data pelamar.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Ya, export",
      cancelButtonText: "Batal",
      reverseButtons: true,
    }).then((result) => {
      if (result.isConfirmed) {
        exportApplicationsMutation.mutate();
      }
    });
  };

  const handleCreateTrainersBulk = () => {
    if (!selectedApplications.length) {
      showToast(
        "Pilih pelamar",
        "Checklist pelamar diterima yang ingin ditambahkan.",
        "info",
      );
      return;
    }

    const acceptedApplications = selectedApplications.filter(
      isAcceptedApplication,
    );

    if (!acceptedApplications.length) {
      showToast(
        "Tidak dapat diproses",
        "Pilih pelamar dengan status Diterima terlebih dahulu.",
        "info",
      );
      return;
    }

    const trainerCandidates = acceptedApplications.filter(
      (application) => !isTrainerApplication(application),
    );

    if (!trainerCandidates.length) {
      showToast(
        "Sudah terdaftar sebagai pelatih",
        `Pelamar berikut sudah terdaftar sebagai pelatih:\n\n${acceptedApplications
          .map((application) => application.name)
          .join("\n")}`,
        "info",
      );
      return;
    }

    Swal.fire({
      title: "Jadikan pelatih?",
      text: `${trainerCandidates.length} pelamar Diterima akan ditambahkan sebagai pelatih.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Ya, jadikan pelatih",
      cancelButtonText: "Batal",
    }).then((result) => {
      if (result.isConfirmed) {
        createTrainersBulkMutation.mutate(trainerCandidates);
      }
    });
  };

  const handleStartSelectedApplications = () => {
    if (!selectedApplications.length) {
      showToast(
        "Pilih pelamar",
        "Checklist pelamar yang ingin diproses.",
        "info",
      );
      return;
    }

    const pendingApplications = selectedApplications.filter(
      (application) => normalizeValue(application.status) === "pending",
    );

    if (!pendingApplications.length) {
      showToast(
        "Tidak dapat diproses",
        "Hanya lamaran dengan status Pending yang dapat diproses.",
        "warning",
      );
      return;
    }

    Swal.fire({
      title: "Mulai tahap rekrutmen?",
      text: `${pendingApplications.length} pelamar Pending akan dimasukkan ke tahap rekrutmen.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Ya, mulai",
      cancelButtonText: "Batal",
    }).then((result) => {
      if (result.isConfirmed) {
        startSelectedApplicationsMutation.mutate(pendingApplications);
      }
    });
  };

  const handleRejectSelectedApplications = () => {
    if (!selectedApplications.length) {
      showToast(
        "Pilih pelamar",
        "Checklist pelamar yang ingin ditolak.",
        "info",
      );
      return;
    }

    const rejectableApplications = selectedApplications.filter(
      isRejectableApplication,
    );

    if (!rejectableApplications.length) {
      return;
    }

    Swal.fire({
      title: "Tolak pelamar terpilih?",
      text: `${rejectableApplications.length} pelamar akan diproses sebagai tidak lulus.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Ya, tolak",
      cancelButtonText: "Batal",
    }).then((result) => {
      if (result.isConfirmed) {
        rejectSelectedApplicationsMutation.mutate(rejectableApplications);
      }
    });
  };

  const isBatchProcessing =
    startSelectedApplicationsMutation.isPending ||
    rejectSelectedApplicationsMutation.isPending ||
    createTrainersBulkMutation.isPending;

  const selectedAcceptedApplications = selectedApplications.filter(
    isAcceptedApplication,
  );
  const selectedTrainerCandidates = selectedAcceptedApplications.filter(
    (application) => !isTrainerApplication(application),
  );
  const selectedRegisteredTrainers =
    selectedAcceptedApplications.filter(isTrainerApplication);
  const selectedRejectedApplications = selectedApplications.filter(
    isRejectedApplication,
  );
  const selectedRejectableApplications = selectedApplications.filter(
    isRejectableApplication,
  );
  const selectedPendingCandidates = selectedApplications.filter(
    (application) => normalizeValue(application.status) === "pending",
  );

  const columns = useMemo(
    () => [
      {
        Header: "Nama",
        accessor: "name",
        width: "24%",
        Cell: ({ row }) => (
          <div className="flex max-w-full min-w-0 items-center justify-between gap-2 text-left">
            <div className="min-w-0 flex-1">
              <p
                className="break-words whitespace-normal font-semibold text-slate-700 dark:text-slate-200"
                title={row.original.name}
              >
                {row.original.name}
              </p>
              {row.original.phoneNumber !== "-" ? (
                <a
                  href={
                    row.original.whatsappLink ||
                    getWhatsappHref(row.original.phoneNumber)
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block break-words whitespace-normal text-xs font-medium text-success-600 hover:underline"
                  onClick={(event) => event.stopPropagation()}
                  title={row.original.phoneNumber}
                >
                  {row.original.phoneNumber}
                </a>
              ) : (
                <p className="mt-1 text-xs text-slate-400">-</p>
              )}
            </div>
            {isTrainerApplication(row.original) && (
              <div className="flex flex-none items-center justify-end">
                <Badge tone="green" icon="heroicons-outline:check-circle">
                  Pelatih
                </Badge>
              </div>
            )}
          </div>
        ),
      },
      {
        Header: "Loker",
        accessor: "jobDisplay",
        width: "24%",
        Cell: ({ cell }) => <span>{cell.value}</span>,
      },
      {
        Header: "Gender",
        accessor: "genderDisplay",
        width: "11%",
        Cell: ({ cell, row }) => (
          <Badge
            tone={genderTone(row.original.gender, row.original.genderDisplay)}
          >
            {cell.value}
          </Badge>
        ),
      },
      {
        Header: "Pendidikan",
        accessor: "educationLevelDisplay",
        width: "18%",
        Cell: ({ row }) => <EducationDetails application={row.original} />,
      },
      {
        Header: "Pengalaman",
        accessor: "coachExperienceDisplay",
        width: "13%",
        Cell: ({ cell }) => <span>{cell.value || "-"}</span>,
      },
      {
        Header: "CV",
        accessor: "uploadCv",
        width: "10%",
        Cell: ({ cell }) =>
          isSafeDocumentLink(cell.value) ? (
            <a
              href={resolveProductionMediaUrl(cell.value)}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => event.stopPropagation()}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-primary-100 bg-primary-50 px-3 text-xs font-bold text-primary-600 transition hover:border-primary-200 hover:bg-primary-100 dark:border-primary-500/20 dark:bg-primary-500/10 dark:text-primary-300"
              title="Lihat CV"
            >
              <Icon icon="heroicons-outline:document-text" width={16} />
              Lihat CV
            </a>
          ) : (
            <span className="text-slate-400">-</span>
          ),
      },
      {
        Header: "Status Pekerjaan",
        accessor: "contractSystemDisplay",
        width: "14%",
        Cell: ({ cell, row }) => (
          <Badge tone={contractSystemTone(row.original.contractSystem)}>
            {cell.value}
          </Badge>
        ),
      },
      {
        Header: "Status Pelamar",
        accessor: "statusDisplay",
        width: "12%",
        Cell: ({ row }) => (
          <Badge
            tone={statusTone(row.original.status)}
            icon={statusIcon(row.original.status)}
          >
            {row.original.statusDisplay}
          </Badge>
        ),
      },
      {
        Header: "Detail",
        accessor: "detail",
        id: "action",
        sticky: "right",
        Cell: ({ row }) => (
          <div className="flex items-center justify-center gap-2">
            <TableAction
              action={{
                name: "Detail",
                icon: "heroicons-outline:eye",
                onClick: () => navigate(`/karir/rekruitmen/${row.original.id}`),
              }}
              row={{ row }}
            />
          </div>
        ),
      },
    ],
    [navigate],
  );

  const selectOptions = {
    departments: [
      { value: "", label: "Semua department" },
      ...departmentOptions,
    ],
    jobs: [{ value: "", label: "Semua loker" }, ...combinedJobOptions],
    contractSystems: [
      { value: "", label: "Semua status" },
      ...backendFilterOptions.contractSystems,
    ],
    statuses: [
      { value: "", label: "Semua status" },
      ...backendFilterOptions.statuses,
    ],
    working: [{ value: "", label: "Semua kondisi" }, ...backendFilterOptions.working],
  };

  return (
    <div className="career-recruitment-page min-w-0 space-y-5">
      <div className="career-recruitment-toolbar">
        <Search
          searchValue={searchInput}
          handleSearch={handleSearch}
          isLoading={applicationsQuery.isFetching}
          placeholder="Cari pelamar"
          align="left"
        />
      </div>

      <FilterSidebar
        title="Filter Pelamar"
        open={isFilterModalOpen}
        onOpen={() => setIsFilterModalOpen(true)}
        onClose={() => {
          setIsFilterModalOpen(false);
          setOpenFilterDropdown(null);
        }}
        activeCount={activeFilterCount}
        widthClass="max-w-lg"
        contentClassName="career-recruitment-filter-sidebar"
        statusText={
          activeFilterCount
            ? `${activeFilterCount} filter aktif`
            : "Belum ada filter aktif."
        }
        headerAction={
          <button
            type="button"
            onClick={handleResetFilter}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-md bg-slate-100 px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200"
          >
            <Icon icon="heroicons-outline:arrow-path" width={16} />
            <span className="hidden min-[400px]:inline">Reset Filter</span>
          </button>
        }
      >
        <div className="career-recruitment-filter-content flex flex-col gap-4">
          <div className="career-recruitment-filter-grid grid min-w-0 grid-cols-1 gap-4 pt-1">
            <FilterDate
              label="Tanggal Dari"
              value={dateFromFilter}
              max={dateToFilter || undefined}
              onChange={handleFilterChange(setDateFromFilter)}
              onOpen={closeMultiFilterDropdown}
            />
            <FilterDate
              label="Tanggal Sampai"
              value={dateToFilter}
              min={dateFromFilter || undefined}
              onChange={handleFilterChange(setDateToFilter)}
              onOpen={closeMultiFilterDropdown}
            />
            <FilterSelect
              label="Department"
              value={departmentFilter}
              options={selectOptions.departments}
              onChange={handleDepartmentChange}
              onOpen={closeMultiFilterDropdown}
            />
            <FilterSelect
              label="Loker"
              value={jobFilter}
              options={selectOptions.jobs}
              onChange={handleJobChange}
              onOpen={closeMultiFilterDropdown}
            />
            <FilterSelect
              label="Status Pekerjaan"
              value={contractSystemFilter}
              options={selectOptions.contractSystems}
              onChange={handleFilterChange(setContractSystemFilter)}
              onOpen={closeMultiFilterDropdown}
            />
            <FilterSelect
              label="Status"
              value={statusFilter}
              options={selectOptions.statuses}
              onChange={handleFilterChange(setStatusFilter)}
              onOpen={closeMultiFilterDropdown}
            />
            <FilterSelect
              label="Sedang Bekerja"
              value={workingFilter}
              options={selectOptions.working}
              onChange={handleFilterChange(setWorkingFilter)}
              onOpen={closeMultiFilterDropdown}
            />
          </div>

          <div className="career-recruitment-advanced-grid grid grid-cols-1 gap-4">
            <CheckboxGroup
              id="gender-filter"
              title="Gender"
              options={backendFilterOptions.genders}
              selectedValues={genderFilter}
              onChange={toggleMultiFilter(setGenderFilter)}
              isOpen={openFilterDropdown === "gender"}
              onToggle={() => toggleFilterDropdown("gender")}
            />
            <CheckboxGroup
              id="marital-status-filter"
              title="Status Pernikahan"
              options={backendFilterOptions.maritalStatuses}
              selectedValues={maritalStatusFilter}
              onChange={toggleMultiFilter(setMaritalStatusFilter)}
              isOpen={openFilterDropdown === "maritalStatus"}
              onToggle={() => toggleFilterDropdown("maritalStatus")}
            />
            <CheckboxGroup
              id="religion-filter"
              title="Agama"
              options={backendFilterOptions.religions}
              selectedValues={religionFilter}
              onChange={toggleMultiFilter(setReligionFilter)}
              isOpen={openFilterDropdown === "religion"}
              onToggle={() => toggleFilterDropdown("religion")}
            />
            <CheckboxGroup
              id="education-level-filter"
              title="Pendidikan"
              options={backendFilterOptions.educationLevels}
              selectedValues={educationLevelFilter}
              onChange={toggleMultiFilter(setEducationLevelFilter)}
              isOpen={openFilterDropdown === "educationLevel"}
              onToggle={() => toggleFilterDropdown("educationLevel")}
            />
            <CheckboxGroup
              id="education-status-filter"
              title="Status Pendidikan"
              options={backendFilterOptions.educationStatuses}
              selectedValues={educationStatusFilter}
              onChange={toggleMultiFilter(setEducationStatusFilter)}
              isOpen={openFilterDropdown === "educationStatus"}
              onToggle={() => toggleFilterDropdown("educationStatus")}
            />
            <CheckboxGroup
              id="coach-experience-filter"
              title="Pengalaman Coach"
              options={backendFilterOptions.coachExperiences}
              selectedValues={coachExperienceFilter}
              onChange={toggleMultiFilter(setCoachExperienceFilter)}
              isOpen={openFilterDropdown === "coachExperience"}
              onToggle={() => toggleFilterDropdown("coachExperience")}
            />
            <CheckboxGroup
              id="source-filter"
              title="Sumber"
              options={backendFilterOptions.sources}
              selectedValues={sourceFilter}
              onChange={toggleMultiFilter(setSourceFilter)}
              isOpen={openFilterDropdown === "source"}
              onToggle={() => toggleFilterDropdown("source")}
            />
          </div>
        </div>
      </FilterSidebar>

      <Card
        title="Rekruitmen"
        bodyClass="p-4 sm:p-6"
        className="career-recruitment-card min-w-0 overflow-hidden"
        headerslot={
          <div className="career-recruitment-bulk-actions flex min-w-0 flex-wrap items-center gap-2">
            {grants.can("export") && <button
              type="button"
              onClick={handleExportApplications}
              disabled={exportApplicationsMutation.isPending}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary-500 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Icon
                icon={
                  exportApplicationsMutation.isPending
                    ? "heroicons-outline:arrow-path"
                    : "heroicons-outline:arrow-down-tray"
                }
                width={18}
                className={
                  exportApplicationsMutation.isPending ? "animate-spin" : ""
                }
              />
              {exportApplicationsMutation.isPending
                ? "Mengekspor..."
                : "Export"}
            </button>}
            {selectedApplications.length > 0 && (
              <div className="mr-1 inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <span>{selectedPendingCandidates.length} Pending</span>
                <span className="text-slate-300 dark:text-slate-600">|</span>
                <span>{selectedAcceptedApplications.length} Diterima</span>
              </div>
            )}
            {selectedTrainerCandidates.length > 0 && (
              grants.can("create_trainer") && <button
                type="button"
                onClick={handleCreateTrainersBulk}
                disabled={isBatchProcessing}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-success-500 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-success-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon icon="heroicons-outline:user-add" width={18} />
                {createTrainersBulkMutation.isPending
                  ? "Memproses..."
                  : `Jadikan Pelatih (${selectedTrainerCandidates.length})`}
              </button>
            )}
            {selectedRegisteredTrainers.length > 0 && (
              <button
                type="button"
                disabled
                className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center gap-2 rounded-md border border-success-200 bg-success-50 px-4 text-sm font-bold text-success-600 opacity-70 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300"
                title="Pelamar sudah terdaftar sebagai pelatih"
              >
                <Icon icon="heroicons-outline:badge-check" width={18} />
                {selectedRegisteredTrainers.length > 1
                  ? `Pelatih (${selectedRegisteredTrainers.length})`
                  : "Pelatih"}
              </button>
            )}
            {selectedPendingCandidates.length > 0 && (
              grants.change && <button
                type="button"
                onClick={handleStartSelectedApplications}
                disabled={isBatchProcessing}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-success-500 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-success-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon icon="heroicons-outline:check-circle" width={18} />
                {startSelectedApplicationsMutation.isPending
                  ? "Memproses..."
                  : `Mulai Tahap (${selectedPendingCandidates.length})`}
              </button>
            )}
            {selectedRejectableApplications.length > 0 && (
              grants.can("process") && <button
                type="button"
                onClick={handleRejectSelectedApplications}
                disabled={isBatchProcessing}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-danger-500 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-danger-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon icon="heroicons-outline:x-circle" width={18} />
                {rejectSelectedApplicationsMutation.isPending
                  ? "Memproses..."
                  : `Tolak (${selectedRejectableApplications.length})`}
              </button>
            )}
            {selectedRejectedApplications.length > 0 &&
              selectedRejectableApplications.length === 0 && (
                <button
                  type="button"
                  disabled
                  className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center gap-2 rounded-md border border-danger-200 bg-danger-50 px-4 text-sm font-bold text-danger-600 opacity-70 dark:border-danger-500/30 dark:bg-danger-500/10 dark:text-danger-300"
                >
                  <Icon icon="heroicons-outline:x-circle" width={18} />
                  {selectedRejectedApplications.length > 1
                    ? `Ditolak (${selectedRejectedApplications.length})`
                    : "Ditolak"}
                </button>
              )}
          </div>
        }
      >
        {selectedApplicationIds.length ? (
          <div className="mb-5 text-sm font-semibold text-slate-500">
            {selectedApplicationIds.length} pelamar dipilih
          </div>
        ) : null}

        {!applicationsQuery.isError &&
          (departmentsQuery.isError ||
            jobsOptionsQuery.isError ||
            branchesQuery.isError) && (
            <CareerErrorState
              compact
              className="mb-5"
              title="Sebagian filter belum tersedia"
              error={
                departmentsQuery.error ||
                jobsOptionsQuery.error ||
                branchesQuery.error
              }
              fallback="Pilihan filter pelamar belum dapat dimuat."
              onRetry={() =>
                Promise.allSettled([
                  departmentsQuery.refetch(),
                  jobsOptionsQuery.refetch(),
                  branchesQuery.refetch(),
                ])
              }
              isRetrying={
                departmentsQuery.isFetching ||
                jobsOptionsQuery.isFetching ||
                branchesQuery.isFetching
              }
            />
          )}

        {applicationsQuery.isLoading ? (
          <SkeletionTable />
        ) : applicationsQuery.isError ? (
          <CareerErrorState
            error={applicationsQuery.error}
            fallback="Data pelamar belum dapat dimuat. Silakan coba lagi."
            onRetry={() =>
              Promise.allSettled([
                applicationsQuery.refetch(),
                departmentsQuery.refetch(),
                jobsOptionsQuery.refetch(),
                branchesQuery.refetch(),
              ])
            }
            isRetrying={applicationsQuery.isFetching}
          />
        ) : (
          <>
            <div className="space-y-3 md:hidden" aria-label="Daftar pelamar">
              {listData.results.map((application) => {
                const isSelected = selectedApplicationIds.includes(
                  application.id,
                );
                return (
                  <article
                    key={application.id}
                    className={`rounded-xl border p-4 shadow-sm transition ${isSelected ? "border-primary-300 bg-primary-50 dark:border-primary-500/50 dark:bg-primary-500/10" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"}`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <label
                        className="flex min-h-[44px] shrink-0 cursor-pointer items-start pt-1"
                        aria-label={`Pilih ${application.name}`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleMobileSelection(application)}
                          className="h-5 w-5 rounded border-slate-300 text-primary-500 focus:ring-primary-500"
                        />
                      </label>
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h2 className="break-words text-sm font-bold leading-5 text-slate-800 dark:text-slate-100">
                              {application.name}
                            </h2>
                            {application.phoneNumber !== "-" && (
                              <a
                                href={
                                  application.whatsappLink ||
                                  getWhatsappHref(application.phoneNumber)
                                }
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1 inline-block break-all text-xs font-semibold text-success-600 hover:underline"
                              >
                                {application.phoneNumber}
                              </a>
                            )}
                          </div>
                          <Badge
                            tone={statusTone(application.status)}
                            icon={statusIcon(application.status)}
                          >
                            {application.statusDisplay}
                          </Badge>
                        </div>

                        {isTrainerApplication(application) && (
                          <div className="mt-2">
                            <Badge
                              tone="green"
                              icon="heroicons-outline:check-circle"
                            >
                              Pelatih
                            </Badge>
                          </div>
                        )}
                      </div>
                    </div>

                    <dl className="mt-4 grid grid-cols-1 gap-3 text-xs min-[380px]:grid-cols-2">
                      <div className="min-w-0 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Loker
                        </dt>
                        <dd className="mt-1 break-words font-medium text-slate-700 dark:text-slate-200">
                          {application.jobDisplay}
                        </dd>
                      </div>
                      <div className="min-w-0 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Gender
                        </dt>
                        <dd className="mt-1 break-words font-medium text-slate-700 dark:text-slate-200">
                          <Badge
                            tone={genderTone(
                              application.gender,
                              application.genderDisplay,
                            )}
                          >
                            {application.genderDisplay}
                          </Badge>
                        </dd>
                      </div>
                      <div className="min-w-0 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Status pekerjaan
                        </dt>
                        <dd className="mt-1 break-words font-medium text-slate-700 dark:text-slate-200">
                          {application.contractSystemDisplay}
                        </dd>
                      </div>
                      <div className="min-w-0 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Pendidikan
                        </dt>
                        <dd className="mt-1 break-words font-medium text-slate-700 dark:text-slate-200">
                          <EducationDetails application={application} compact />
                        </dd>
                      </div>
                      <div className="min-w-0 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Pengalaman
                        </dt>
                        <dd className="mt-1 break-words font-medium text-slate-700 dark:text-slate-200">
                          {application.coachExperienceDisplay || "-"}
                        </dd>
                      </div>
                      <div className="min-w-0 rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          CV
                        </dt>
                        <dd className="mt-1">
                          {isSafeDocumentLink(application.uploadCv) ? (
                            <a
                              href={resolveProductionMediaUrl(
                                application.uploadCv,
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-primary-100 bg-primary-50 px-3 text-xs font-bold text-primary-600 transition hover:bg-primary-100 dark:border-primary-500/20 dark:bg-primary-500/10 dark:text-primary-300"
                            >
                              <Icon
                                icon="heroicons-outline:document-text"
                                width={16}
                              />
                              Lihat CV
                            </a>
                          ) : (
                            <span className="font-medium text-slate-400">-</span>
                          )}
                        </dd>
                      </div>
                    </dl>

                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/karir/rekruitmen/${application.id}`)
                      }
                      className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-4 text-sm font-bold text-primary-600 transition hover:bg-primary-100 dark:border-primary-500/30 dark:bg-primary-500/10 dark:text-primary-300"
                    >
                      <Icon icon="heroicons-outline:eye" width={18} />
                      Lihat detail
                    </button>
                  </article>
                );
              })}
            </div>

            <div className="hidden min-w-0 md:block">
              <p className="career-recruitment-table-hint mb-3 items-center gap-2 text-xs text-slate-500 dark:text-slate-300">
                <Icon icon="heroicons-outline:arrows-right-left" width={17} />
                Geser tabel ke samping untuk melihat semua informasi.
              </p>
              <Table
                key={selectionResetKey}
                tableId="karir-rekruitmen-table"
                listData={listData}
                listColumn={columns}
                isAction
                isCheckbox
                onSelectionChange={handleSelectionChange}
                actionColumnClass="w-36 min-w-[9rem]"
                bodyCellAlign="center"
                comfortableBodyCellClassName="!py-5"
                tableMinWidth="1220px"
                selectionColumnWidth={48}
              />
            </div>

            {listData.results.length === 0 && (
              <div className="rounded-b-lg border-x border-b border-slate-200 bg-white px-4 py-10 text-center text-sm font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                Tidak ada pelamar yang sesuai dengan filter.
              </div>
            )}

            <PaginationComponent
              pageSize={pageSize}
              pageIndex={safePageIndex}
              pageCount={pageCount}
              canPreviousPage={safePageIndex > 0}
              canNextPage={safePageIndex < pageCount - 1}
              gotoPage={(page) => setPageIndex(page)}
              previousPage={() => setPageIndex((page) => Math.max(0, page - 1))}
              nextPage={() =>
                setPageIndex((page) => Math.min(pageCount - 1, page + 1))
              }
              setPageSize={(size) => {
                setPageSize(size);
                resetToFirstPage();
              }}
            />
          </>
        )}
      </Card>
    </div>
  );
};

export default Rekruitmen;

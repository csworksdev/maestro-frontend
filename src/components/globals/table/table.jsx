import React, {
  memo,
  useMemo,
  useRef,
  useEffect,
  useCallback,
  useLayoutEffect,
  useState,
} from "react";
import { useDispatch, useSelector } from "react-redux";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";
import Dropdown from "@/components/ui/Dropdown";
import { handleTableDensity } from "@/store/layout";
import { useAuthStore } from "@/redux/slicers/authSlice";
import {
  useTable,
  usePagination,
  useSortBy,
  useGlobalFilter,
  useFilters,
  useRowSelect,
} from "react-table";

const IndeterminateCheckbox = React.forwardRef(
  (
    { indeterminate, isHeader, rows, rowId, onSelectionChange, ...rest },
    ref,
  ) => {
    const defaultRef = React.useRef();
    const resolvedRef = ref || defaultRef;

    useEffect(() => {
      if (resolvedRef.current) {
        resolvedRef.current.indeterminate = indeterminate;
      }
    }, [resolvedRef, indeterminate]);

    return (
      <input
        type="checkbox"
        ref={resolvedRef}
        {...rest}
        onChange={(e) => {
          rest.onChange?.(e);

          if (e.target.checked) {
            if (isHeader) {
              onSelectionChange?.(rows);
            } else if (rowId) {
              onSelectionChange?.([rowId]);
            }
          }
        }}
        className="table-checkbox"
      />
    );
  },
);

const toCssSize = (value) =>
  typeof value === "number" ? `${value}px` : value;

const isActionColumn = (column) => {
  const id = String(column?.id ?? column?.accessor ?? "").toLowerCase();
  const header = typeof column?.Header === "string" ? column.Header.toLowerCase() : "";
  return id === "action" || id === "actions" || header === "action" || header === "aksi";
};

const Table = ({
  tableId,
  listData,
  listColumn,
  handleSearch,
  isAction = true,
  isCheckbox = false,
  isPagination = true,
  onSelectionChange,
  getRowClassName,
  actionColumnClass = "w-36 min-w-[9rem]",
  selectionColumnWidth = 48,
  fitToContainer = false,
  tableMinWidth,
  bodyCellAlign = "left",
  comfortableBodyCellClassName = "",
  autoColumnMaxWidth = 320,
  responsiveColumnMinWidth = 150,
  tightHorizontalSpacing = false,
}) => {
  const dispatch = useDispatch();
  const density = useSelector(
    (state) => state.layout?.tableDensity || "comfortable",
  );
  const userId = useAuthStore((state) => state.data?.user_id);
  const columns = useMemo(
    () =>
      listColumn.map((col, index) => ({
        ...col,
        id:
          col.id ??
          (typeof col.accessor === "string" ? col.accessor : `col_${index}`),
        width: col.width || 120,
        autoWidthStyle: {
          minWidth: toCssSize(col.minWidth),
          maxWidth: toCssSize(col.maxWidth ?? autoColumnMaxWidth),
        },
      })),
    [listColumn, autoColumnMaxWidth],
  );

  const data = useMemo(() => listData?.results ?? [], [listData]);

  const storageKey =
    tableId && userId ? `table_cols_${userId}_${tableId}` : null;

  const [hiddenColumnIds, setHiddenColumnIds] = useState(() => {
    if (!storageKey) return [];
    try {
      return JSON.parse(localStorage.getItem(storageKey)) ?? [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!storageKey) return;
    localStorage.setItem(storageKey, JSON.stringify(hiddenColumnIds));
  }, [hiddenColumnIds, storageKey]);

  const isColumnLocked = useCallback(
    (column) =>
      column.disableHiding ||
      column.sticky === "right" ||
      column.id === "action" ||
      column.accessor === "action",
    [],
  );

  const visibleColumns = useMemo(
    () =>
      columns.filter(
        (column) =>
          isColumnLocked(column) || !hiddenColumnIds.includes(column.id),
      ),
    [columns, hiddenColumnIds, isColumnLocked],
  );
  const actionColumn = useMemo(
    () => visibleColumns.find(isActionColumn),
    [visibleColumns],
  );
  const hasActionColumn = Boolean(actionColumn);
  const responsiveMinWidth = Math.max(
    640,
    visibleColumns.filter((column) => !isActionColumn(column)).reduce((width, column) => width + Math.max(Number(column.minWidth || column.width) || 120, responsiveColumnMinWidth), 0) +
      (isCheckbox ? selectionColumnWidth : 0),
  );

  const headerDensityClass = (tight = tightHorizontalSpacing) => fitToContainer
    ? "text-[11px] !px-2 !py-3"
    : density === "compact"
      ? `text-[11px] ${tight ? "!px-2" : "!px-3"} !py-3`
      : `text-xs ${tight ? "!px-3" : "!px-4"} !py-4`;
  const cellDensityClass = (tight = tightHorizontalSpacing) => fitToContainer
    ? "text-xs !px-2 !py-3"
    : density === "compact"
      ? `text-xs ${tight ? "!px-2" : "!px-3"} !py-2.5`
      : `text-sm ${tight ? "!px-3" : "!px-4"} !py-4`;
  const bodyCellAlignClass = (align = bodyCellAlign) =>
    align === "center" ? "text-center" : "text-left";
  const bodyCellSpacingClass =
    !fitToContainer && density === "comfortable"
      ? comfortableBodyCellClassName
      : "";

  const tableInstance = useTable(
    {
      columns: visibleColumns,
      data,
      manualPagination: isPagination,
      manualFilters: true,
      pageCount:
        isPagination && data.length > 0
          ? Math.ceil((listData?.count ?? data.length) / data.length)
          : 0,
    },
    useFilters,
    useGlobalFilter,
    useSortBy,
    usePagination,
    useRowSelect,
    (hooks) => {
      if (isCheckbox) {
        hooks.visibleColumns.push((cols) => [
          {
            id: "selection",
            width: selectionColumnWidth,
            minWidth: selectionColumnWidth,
            maxWidth: selectionColumnWidth,
            Header: ({ getToggleAllRowsSelectedProps, rows }) => (
              <IndeterminateCheckbox
                {...getToggleAllRowsSelectedProps()}
                isHeader
                rows={rows.map((r) => r.original.id)}
                onSelectionChange={onSelectionChange}
              />
            ),
            Cell: ({ row }) => (
              <IndeterminateCheckbox
                {...row.getToggleRowSelectedProps()}
                rowId={row.original.id}
                onSelectionChange={onSelectionChange}
              />
            ),
          },
          ...cols,
        ]);
      }
    },
  );

  const {
    getTableProps,
    getTableBodyProps,
    headerGroups,
    page,
    prepareRow,
    selectedFlatRows,
    setPageSize,
  } = tableInstance;

  const scrollableHeaderRowsRef = useRef([]);
  const fixedHeaderRowsRef = useRef([]);
  const scrollableRowsRef = useRef([]);
  const fixedRowsRef = useRef([]);
  const prevRowsRef = useRef([]);
  const scrollableBodyRef = useRef(null);
  const [showActionDivider, setShowActionDivider] = useState(false);

  useEffect(() => {
    const element = scrollableBodyRef.current;
    if (!element || !hasActionColumn) {
      setShowActionDivider(false);
      return undefined;
    }

    const updateActionDivider = () => {
      const hasOverflow = element.scrollWidth > element.clientWidth + 1;
      const hasHiddenContentOnRight = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
      setShowActionDivider(hasOverflow && hasHiddenContentOnRight);
    };

    updateActionDivider();
    element.addEventListener("scroll", updateActionDivider, { passive: true });
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(updateActionDivider)
      : null;
    observer?.observe(element);
    if (element.firstElementChild) observer?.observe(element.firstElementChild);
    window.addEventListener("resize", updateActionDivider);

    return () => {
      element.removeEventListener("scroll", updateActionDivider);
      observer?.disconnect();
      window.removeEventListener("resize", updateActionDivider);
    };
  }, [data.length, density, fitToContainer, hasActionColumn, visibleColumns]);

  // 🔄 Sync selection changes
  useEffect(() => {
    const prevIds = prevRowsRef.current.map((r) => r.original?.id);
    const newIds = selectedFlatRows.map((r) => r.original?.id);

    const isSame =
      prevIds.length === newIds.length &&
      prevIds.every((id, i) => id === newIds[i]);

    if (!isSame) {
      onSelectionChange?.(selectedFlatRows);
    }
    prevRowsRef.current = selectedFlatRows;
  }, [selectedFlatRows, onSelectionChange]);

  // 🔄 Sync row + header heights
  const synchronizeHeights = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }

    const scrollableHeaders = scrollableHeaderRowsRef.current.filter(Boolean);
    const fixedHeaders = fixedHeaderRowsRef.current.filter(Boolean);
    const scrollableRows = scrollableRowsRef.current.filter(Boolean);
    const fixedRows = fixedRowsRef.current.filter(Boolean);

    const resetHeights = (elements) => {
      elements.forEach((element) => {
        if (element) {
          element.style.height = "auto";
        }
      });
    };

    resetHeights(scrollableHeaders);
    resetHeights(fixedHeaders);
    resetHeights(scrollableRows);
    resetHeights(fixedRows);

    window.requestAnimationFrame(() => {
      scrollableHeaders.forEach((header, idx) => {
        const partner = fixedHeaders[idx];
        if (!header || !partner) return;
        const height = Math.max(header.offsetHeight, partner.offsetHeight);
        header.style.height = `${height}px`;
        partner.style.height = `${height}px`;
      });

      scrollableRows.forEach((row, idx) => {
        const partner = fixedRows[idx];
        if (!row || !partner) return;
        const height = Math.max(row.offsetHeight, partner.offsetHeight);
        row.style.height = `${height}px`;
        partner.style.height = `${height}px`;
      });
    });
  }, []);

  useLayoutEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    synchronizeHeights();

    const elements = [
      ...scrollableHeaderRowsRef.current,
      ...fixedHeaderRowsRef.current,
      ...scrollableRowsRef.current,
      ...fixedRowsRef.current,
    ].filter(Boolean);

    let observer = null;

    if ("ResizeObserver" in window) {
      observer = new ResizeObserver(() => synchronizeHeights());
      elements.forEach((element) => observer.observe(element));
    }

    const handleResize = () => synchronizeHeights();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (observer) {
        observer.disconnect();
      }
    };
  }, [page, listData, density, visibleColumns, synchronizeHeights]);

  // 🚫 pagination dimatikan → tampilkan semua baris yang ada
  useEffect(() => {
    if (!isPagination) {
      setPageSize(data.length || 10);
    }
  }, [isPagination, data.length, setPageSize]);

  // ✅ Render Header
  const renderHeader = (headerGroup, idx, fixed = false) => (
    <tr
      {...headerGroup.getHeaderGroupProps()}
      ref={(el) => {
        if (fixed) {
          fixedHeaderRowsRef.current[idx] = el;
        } else {
          scrollableHeaderRowsRef.current[idx] = el;
        }
      }}
      key={idx}
    >
      {fixed ? (
        <th
          className={`table-th text-center text-nowrap bg-slate-50 dark:bg-slate-900 ${headerDensityClass()}`}
        >
          {headerGroup.headers.find(isActionColumn)?.render("Header")}
        </th>
      ) : (
        headerGroup.headers.filter((column) => !isActionColumn(column)).map(
          (col) => {
            const sortIcon = col.isSorted ? (
              <Icon
                icon={
                  col.isSortedDesc
                    ? "heroicons-outline:chevron-down"
                    : "heroicons-outline:chevron-up"
                }
                width={14}
                className="text-slate-400"
              />
            ) : null;

            return (
              <th
                {...col.getHeaderProps(col.getSortByToggleProps())}
                style={col.autoWidthStyle}
                className={`table-th whitespace-normal break-words text-center bg-slate-50 dark:bg-slate-900 ${headerDensityClass(col.tightHorizontalSpacing)} ${
                  col.canSort
                    ? "cursor-pointer select-none hover:text-slate-900 dark:hover:text-slate-100"
                    : ""
                }`}
                key={col.id}
              >
                <div
                  className="inline-flex max-w-full items-center justify-center gap-1.5 whitespace-normal break-words"
                  style={col.autoWidthStyle}
                >
                  <span className="min-w-0 break-words">
                    {col.render("Header")}
                  </span>
                  {sortIcon}
                </div>
              </th>
            );
          },
        )
      )}
    </tr>
  );

  // ✅ Render Row
  const renderRow = (row, idx, fixed = false) => {
    prepareRow(row);
    const { key, ...restRowProps } = row.getRowProps();
    const rowClassName = getRowClassName?.(row.original, row, idx) || "";

    return (
      <tr
        {...restRowProps}
        key={idx}
        ref={(el) =>
          fixed
            ? (fixedRowsRef.current[idx] = el)
            : (scrollableRowsRef.current[idx] = el)
        }
        className={`group h-auto transition-colors ${
          idx % 2 === 0
            ? "bg-slate-50 dark:bg-slate-900"
            : "bg-white dark:bg-slate-800"
        } hover:bg-primary-50 dark:hover:bg-slate-700 ${rowClassName}`}
      >
      {fixed ? (
          <td
            className={`table-td text-nowrap align-middle ${cellDensityClass()} ${bodyCellSpacingClass}`}
          >
            {row.cells.find((cell) => isActionColumn(cell.column))?.render("Cell")}
          </td>
        ) : (
          row.cells.filter((cell) => !isActionColumn(cell.column)).map((cell) => {
            const { key, ...restCellProps } = cell.getCellProps();
            return (
              <td
                key={key}
                {...restCellProps}
                style={{
                  ...cell.column.autoWidthStyle,
                  textTransform: "none",
                }}
                className={`table-td whitespace-normal break-words align-middle transition-colors ${cellDensityClass(cell.column.tightHorizontalSpacing)} ${bodyCellAlignClass(cell.column.bodyCellAlign)} ${bodyCellSpacingClass}`}
              >
                <div
                  className="max-w-full whitespace-normal break-words"
                  style={cell.column.autoWidthStyle}
                >
                  {cell.render("Cell")}
                </div>
              </td>
            );
          })
        )}
      </tr>
    );
  };

  return (
    // <Card noborder className="overflow-hidden" bodyClass="p-4 sm:p-5">
    <div className="min-w-0 max-w-full rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-300">
            Tampilan
          </span>
          <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            {[
              { id: "comfortable", label: "Lega" },
              { id: "compact", label: "Ringkas" },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => dispatch(handleTableDensity(option.id))}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wide transition ${
                  density === option.id
                    ? "bg-primary-500 text-white"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
                aria-pressed={density === option.id}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Dropdown
            label={
              <div className="inline-flex items-center gap-2">
                <Icon icon="heroicons-outline:view-columns" width={16} />
                <span>Kolom</span>
              </div>
            }
            wrapperClass="inline-flex"
            labelClass="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-600 transition hover:border-primary-200 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            classMenuItems="mt-2 w-[260px]"
          >
            <div className="p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-300">
                  Pilih Kolom
                </span>
                <button
                  type="button"
                  className="text-[11px] font-semibold uppercase tracking-wider text-primary-600 hover:text-primary-700"
                  onClick={() => setHiddenColumnIds([])}
                >
                  Reset
                </button>
              </div>
              <div className="max-h-64 space-y-1 overflow-auto pr-1">
                {columns.map((column) => {
                  const label =
                    typeof column.Header === "string"
                      ? column.Header
                      : column.id;
                  const locked = isColumnLocked(column);
                  const checked =
                    locked || !hiddenColumnIds.includes(column.id);
                  return (
                    <label
                      key={column.id}
                      className={`flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition ${
                        locked
                          ? "cursor-not-allowed text-slate-400"
                          : "cursor-pointer text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={() => {
                            if (locked) {
                              return;
                            }
                            setHiddenColumnIds((prev) =>
                              prev.includes(column.id)
                                ? prev.filter((id) => id !== column.id)
                                : [...prev, column.id],
                            );
                          }}
                          className="table-checkbox"
                        />
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                          {label}
                        </span>
                      </span>
                      {locked && (
                        <Icon
                          icon="heroicons-outline:lock-closed"
                          width={12}
                          className="text-slate-400"
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          </Dropdown>
        </div>
      </div>
      <div
        className="responsive-table-viewport"
        style={{
          "--responsive-table-min-width": `${responsiveMinWidth}px`,
          "--responsive-table-total-min-width": `${responsiveMinWidth + (hasActionColumn ? 144 : 0)}px`,
        }}
      >
        <div className="responsive-table-track flex">
        {/* Main Table */}
        <div
          ref={scrollableBodyRef}
          className={`responsive-table-main min-w-0 flex-grow scrollable-body ${
            fitToContainer ? "overflow-x-hidden" : "overflow-x-auto"
          }`}
        >
          <table
            {...getTableProps()}
            className="table w-full table-auto divide-y divide-slate-100 dark:divide-slate-700"
            style={{ minWidth: fitToContainer ? undefined : tableMinWidth }}
          >
            <thead className="border-b border-slate-100 dark:border-slate-800">
              {headerGroups.map((hg, idx) => renderHeader(hg, idx, false))}
            </thead>
            <tbody
              {...getTableBodyProps()}
              className="divide-y divide-slate-100 dark:divide-slate-700"
            >
              {page.map((row, idx) => renderRow(row, idx, false))}
            </tbody>
          </table>
        </div>

        {/* Fixed Actions */}
        {hasActionColumn && (
          <div
            className={`${actionColumnClass} fixed-body relative z-10 flex-none bg-white transition-[border-color,box-shadow] duration-200 dark:bg-slate-900 ${
              showActionDivider
                ? "border-l border-slate-200/70 shadow-[-4px_0_8px_-7px_rgba(15,23,42,0.35)] dark:border-slate-700/70 dark:shadow-[-4px_0_8px_-7px_rgba(0,0,0,0.65)]"
                : "border-l border-transparent shadow-none"
            }`}
          >
            <table className={`table ${actionColumnClass} table-fixed`}>
              <thead className="border-b border-slate-100 dark:border-slate-800">
                {headerGroups.map((hg, idx) => renderHeader(hg, idx, true))}
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {page.map((row, idx) => renderRow(row, idx, true))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </div>
    </div>
    // </Card>
  );
};

// ✅ Custom compare → hindari JSON.stringify yang berat
export default memo(Table, (prev, next) => {
  return (
    prev.listData?.results === next.listData?.results &&
    prev.listColumn === next.listColumn &&
    prev.handleSearch === next.handleSearch &&
    prev.getRowClassName === next.getRowClassName &&
    prev.actionColumnClass === next.actionColumnClass &&
    prev.fitToContainer === next.fitToContainer &&
    prev.tableMinWidth === next.tableMinWidth &&
    prev.bodyCellAlign === next.bodyCellAlign &&
    prev.comfortableBodyCellClassName ===
      next.comfortableBodyCellClassName &&
    prev.autoColumnMaxWidth === next.autoColumnMaxWidth &&
    prev.responsiveColumnMinWidth === next.responsiveColumnMinWidth &&
    prev.tightHorizontalSpacing === next.tightHorizontalSpacing &&
    prev.getRowClassName === next.getRowClassName
  );
});

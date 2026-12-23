import { useFeatureActions } from "@/utils/useFeatureActions";
import React, { useRef, useEffect, useState } from "react";
import Card from "@/components/ui/Card";
import Table from "@/components/globals/table/table";
import {
  DeleteKolam,
  getKolamAll,
  UpdateKolamStatus,
} from "@/axios/referensi/kolam";
import Loading from "@/components/Loading";
import Button from "@/components/ui/Button";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import { showToast } from "@/utils/showToast";
import Search from "@/components/globals/table/search";
import PaginationComponent from "@/components/globals/table/pagination";
import TableAction from "@/components/globals/table/tableAction";

const Kolam = () => {
  const componentRef = useRef(null);
  const navigate = useNavigate();
  const [Data, setData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  const [listData, setListData] = useState({ count: 0, results: [] });
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [searchQuery, setSearchQuery] = useState("");

  const grants = useFeatureActions("pool");
  const actions = [
    {
      allowed: grants.change,
      name: "Edit",
      icon: "heroicons:pencil-square",
      onClick: (row) => handleEdit(row.row.original),
    },
    {
      allowed: grants.delete,
      name: "Delete",
      icon: "heroicons-outline:trash",
      onClick: (row) => handleDelete(row.row.original),
      className:
        "bg-danger-500 text-danger-500 bg-opacity-30 hover:bg-opacity-100 hover:text-white",
    },
  ];

  const fetchData = async (page, size, query) => {
    try {
      setIsLoading(true);
      const params = {
        page: page + 1,
        page_size: size,
        search: query,
        include_inactive: true,
      };
      getKolamAll(params)
        .then((res) => {
          if (res) setListData(res.data);
          else showToast("Gagal", "Data tidak dapat dimuat.", "error");
        })
        .finally(() => setIsLoading(false));
    } catch (error) {
      console.error("Error fetching data", error);
    }
  };

  useEffect(() => {
    fetchData(pageIndex, pageSize, searchQuery);
  }, [pageIndex, pageSize, searchQuery]);

  const handlePageChange = (page) => {
    setPageIndex(page);
  };

  const handlePageSizeChange = (size) => {
    setPageSize(size);
  };

  const handleSearch = (query) => {
    setSearchQuery(query);
    setPageIndex(0); // Reset to first page on search
  };

  const handleDelete = (e) => {
    Swal.fire({
      title: "Are you sure?",
      text: "You won't be able to revert this!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#ef4444",
      confirmButtonText: "Yes, delete it!",
    }).then((result) => {
      if (result.isConfirmed) {
        DeleteKolam(e.pool_id).then((res) => {
          if (res?.status) {
            showToast("Deleted!", "Your file has been deleted.", "success");
            fetchData(pageIndex, pageSize, searchQuery);
          }
        });
      }
    });
  };

  const handleEdit = (e) => {
    navigate("Edit", {
      state: {
        isupdate: "true",
        data: e,
      },
    });
  };

  const handleToggleStatus = async (pool) => {
    const nextStatus = !pool.is_active;
    const result = await Swal.fire({
      title: `${nextStatus ? "Aktifkan" : "Nonaktifkan"} kolam?`,
      text: `${pool.name} akan menjadi ${nextStatus ? "aktif" : "nonaktif"}.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: `Ya, ${nextStatus ? "aktifkan" : "nonaktifkan"}`,
      cancelButtonText: "Batal",
      confirmButtonColor: nextStatus ? "#22c55e" : "#f59e0b",
    });

    if (!result.isConfirmed) return;

    try {
      setUpdatingStatusId(pool.pool_id);
      await UpdateKolamStatus(pool, nextStatus);
      await showToast({
        icon: "success",
        title: "Berhasil",
        text: `Kolam berhasil ${nextStatus ? "diaktifkan" : "dinonaktifkan"}.`,
        timer: 1500,
        showConfirmButton: false,
      });
      await fetchData(pageIndex, pageSize, searchQuery);
    } catch (error) {
      showToast(
        "Gagal",
        error.response?.data?.message ??
          error.response?.data?.detail ??
          "Status kolam gagal diperbarui.",
        "error",
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const formatCurrency = (value) => {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return "-";
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const COLUMNS = [
    {
      Header: "Kolam",
      accessor: "name",
      Cell: (row) => {
        return <span>{row?.cell?.value}</span>;
      },
    },
    {
      Header: "Status",
      accessor: "is_active",
      Cell: ({ cell }) => (cell.value ? "Aktif" : "Nonaktif"),
    },
    {
      Header: "Biaya Masuk",
      accessor: "entry_fee",
      Cell: ({ cell }) => formatCurrency(cell.value),
    },
    {
      Header: "Biaya Pengantar",
      accessor: "pengantar_fee",
      Cell: ({ cell }) => formatCurrency(cell.value),
    },
    {
      Header: "Alamat",
      accessor: "address",
      Cell: (row) => {
        return <span>{row?.cell?.value}</span>;
      },
    },
    {
      Header: "Telepon",
      accessor: "phone",
      Cell: (row) => {
        return <span>{row?.cell?.value}</span>;
      },
    },
    {
      Header: "Cabang",
      accessor: "branch_name",
      Cell: (row) => {
        return <span>{row?.cell?.value}</span>;
      },
    },
    {
      Header: "Notes",
      accessor: "notes",
      Cell: (row) => {
        return <span>{row?.cell?.value}</span>;
      },
    },
    {
      Header: "action",
      accessor: "action",
      id: "action",
      sticky: "right",
      Cell: (row) => {
        const pool = row.row.original;
        const statusAction = {
          name: pool.is_active ? "Nonaktifkan" : "Aktifkan",
          icon: updatingStatusId === pool.pool_id
            ? "heroicons-outline:arrow-path"
            : pool.is_active
              ? "heroicons-outline:x-circle"
              : "heroicons-outline:check-circle",
          onClick: () => handleToggleStatus(pool),
          disabled: updatingStatusId !== null,
          isLoading: updatingStatusId === pool.pool_id,
          className: pool.is_active
            ? "bg-warning-500/15 text-warning-600 hover:bg-warning-500 hover:text-white"
            : "bg-success-500/15 text-success-600 hover:bg-success-500 hover:text-white",
        };
        return (
          <div className="flex flex-wrap gap-2 justify-center items-center">
            {grants.change && <TableAction action={statusAction} row={row} />}
            {actions.filter((action) => action.allowed).map((action, index) => (
              <TableAction
                key={action.id || index} // 👈 kasih key DI SINI
                action={action}
                row={row}
              />
            ))}
          </div>
        );
      },
    },
  ];

  return (
    <div className="grid grid-cols-1 justify-end">
      <Card
        title="Kolam"
        headerslot={grants.add &&
          <Button
            text="Tambah"
            icon="heroicons-outline:plus"
            link="add"
            className="btn-primary"
          />
        }
      >
        {isLoading ? (
          <Loading />
        ) : (
          <>
            <Search searchValue={searchQuery} handleSearch={handleSearch} />
            <Table
              tableId={"kolam-table"}
              listData={listData}
              listColumn={COLUMNS}
              searchValue={searchQuery}
              handleSearch={handleSearch}
            />
            <PaginationComponent
              pageSize={pageSize}
              pageIndex={pageIndex}
              pageCount={Math.ceil(listData.count / pageSize)}
              canPreviousPage={pageIndex > 0}
              canNextPage={pageIndex < Math.ceil(listData.count / pageSize) - 1}
              gotoPage={handlePageChange}
              previousPage={() => handlePageChange(pageIndex - 1)}
              nextPage={() => handlePageChange(pageIndex + 1)}
              setPageSize={handlePageSizeChange}
            />
          </>
        )}
      </Card>
    </div>
  );
};

export default Kolam;

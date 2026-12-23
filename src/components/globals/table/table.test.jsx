import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, expect, it } from "vitest";
import store from "@/store";
import Table from "./table";
import { orderMeetingsColumn } from "@/components/OrderMeetings";
import TableXendit from "./tableXendit";

afterEach(cleanup);

it("keeps data columns and actions in one responsive scroll area", () => {
  const columns = [
    { Header: "Nama", accessor: "name" },
    { Header: "Cabang", accessor: "branch" },
    { Header: "Status", accessor: "status" },
    { Header: "Aksi", accessor: "action", Cell: () => "Edit" },
  ];
  const { container } = render(
    <Provider store={store}>
      <Table
        isAction={false}
        listData={{ count: 1, results: [{ name: "Kolam A", branch: "Bandung", status: "Aktif" }] }}
        listColumn={columns}
      />
    </Provider>,
  );

  const viewport = container.querySelector(".responsive-table-viewport");
  expect(viewport).toBeTruthy();
  expect(viewport.querySelector(".responsive-table-main")).toContainElement(screen.getByText("Kolam A"));
  expect(viewport.querySelector(".fixed-body")).toContainElement(screen.getByText("Edit"));
  expect(viewport.style.getPropertyValue("--responsive-table-total-min-width")).toBe("784px");
  expect(viewport.querySelector(".responsive-table-main table")).toHaveClass("table-auto");
});

it("automatically sizes data columns and wraps long cell values", () => {
  const columns = [
    { Header: "Nama", accessor: "name", maxWidth: 180 },
    { Header: "Keterangan", accessor: "description" },
  ];
  const { container } = render(
    <Provider store={store}>
      <Table
        isAction={false}
        listData={{ count: 1, results: [{ name: "Kolam A", description: "nilai-yang-sangat-panjang-tanpa-spasi" }] }}
        listColumn={columns}
      />
    </Provider>,
  );

  const table = container.querySelector(".responsive-table-main table");
  const nameHeader = screen.getByRole("columnheader", { name: "Nama" });
  const descriptionCell = screen.getByText("nilai-yang-sangat-panjang-tanpa-spasi").parentElement;

  expect(table).toHaveClass("table-auto");
  expect(nameHeader).toHaveStyle("max-width: 180px");
  expect(nameHeader).toHaveClass("!px-4");
  expect(descriptionCell).toHaveClass("break-words", "whitespace-normal");
  expect(descriptionCell).toHaveStyle("max-width: 320px");
});

it("keeps the Xendit table wider than a mobile viewport inside its scroll area", () => {
  const { container } = render(
    <TableXendit
      listData={[{ name: "Transaksi A", status: "Lunas" }]}
      listColumn={[{ Header: "Nama", accessor: "name" }, { Header: "Status", accessor: "status" }]}
    />,
  );

  const scrollArea = container.querySelector(".scrollable-body");
  expect(scrollArea).toHaveClass("overflow-x-auto");
  expect(scrollArea.querySelector("table")).toHaveClass("table-auto");
  expect(scrollArea.querySelector("table")).toHaveStyle("min-width: 640px");
});

it("renders the same meeting header and cells in Order and Follow Up", () => {
  const meetings = [
    { meet: 1, real_date: "2026-12-02", is_presence: true, is_paid: true },
    { meet: 2, real_date: null },
  ];
  const renderColumn = (accessor, props) => (
    <Provider store={store}>
      <Table
        {...props}
        isAction={false}
        listData={{ count: 1, results: [{ [accessor]: meetings }] }}
        listColumn={[orderMeetingsColumn(accessor)]}
      />
    </Provider>
  );
  const { rerender } = render(renderColumn("detail", {}));
  const header = screen.getByRole("columnheader", { name: "Pertemuan" }).outerHTML;
  const cell = screen.getByText("1. 2026-12-02").closest("td").outerHTML;
  rerender(renderColumn("meetings", {
    tightHorizontalSpacing: true, autoColumnMaxWidth: 280, bodyCellAlign: "center",
  }));
  expect(screen.getByRole("columnheader", { name: "Pertemuan" }).outerHTML).toEqual(header);
  expect(screen.getByText("1. 2026-12-02").closest("td").outerHTML).toEqual(cell);
});

import { expect, it } from "vitest";
import Menu from "@/constant/menu";
import { availableMenus } from "./availableMenus";

it("keeps payment links out of static menus and cached aliases", () => {
  expect(JSON.stringify(Menu("Superuser"))).not.toMatch(/xendit|invoices/i);
  const order = { childlink: "orders" };
  expect(availableMenus([
    { title: "Xendit", isHeadr: true },
    { link: "/invoices" },
    { title: "Admin", child: [order, { childlink: "history", original_childlink: "/xendit/invoice-history" }] },
  ])).toEqual([{ title: "Admin", child: [order] }]);
});

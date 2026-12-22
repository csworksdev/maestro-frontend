// Existing sessions may still contain provider links or renamed route aliases.
export function availableMenus(menus = []) {
  return menus.flatMap((item) => {
    const routes = [
      item.link, item.originalLink, item.childlink, item.original_childlink,
      item.multiLink, item.originalMultiLink, item.route, item.original_route,
    ];
    if (
      routes.some((route) => /^\/?(xendit|invoices)([/?#]|$)/i.test(route)) ||
      [item.title, item.childtitle, item.multiTitle].some(
        (title) => title?.trim().toLowerCase() === "xendit",
      )
    ) return [];

    const menu = { ...item };
    for (const key of ["child", "multi_menu"]) {
      if (!item[key]?.length) continue;
      menu[key] = availableMenus(item[key]);
      if (!menu[key].length && !routes.some(Boolean)) return [];
    }
    return [menu];
  });
}

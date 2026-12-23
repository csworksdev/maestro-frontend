import React, { useRef, useEffect, useState, useMemo } from "react";

import Navmenu from "./Navmenu";
// import { menuItems } from "@/constant/data";
import SimpleBar from "simplebar-react";
import useSemiDark from "@/hooks/useSemiDark";
import useSkin from "@/hooks/useSkin";
import useDarkMode from "@/hooks/useDarkMode";
import { Link } from "react-router-dom";
import useMobileMenu from "@/hooks/useMobileMenu";
import Icon from "@/components/ui/Icon";

// import images
import MobileLogo from "@/assets/images/logo/logo.png";
import MobileLogoWhite from "@/assets/images/logo/logo-c-white.svg";
import svgRabitImage from "@/assets/images/svg/rabit.svg";
import { performLogout, useAuthStore } from "@/redux/slicers/authSlice";
import Menu from "@/constant/menu";
import { useSubdomainStore } from "@/redux/slicers/subdomainSlice";

const MobileMenu = ({ className = "custom-class" }) => {
  const scrollableNodeRef = useRef();
  const [scroll, setScroll] = useState(false);
  const { user_id, username, roles } = useAuthStore((state) => state.data);

  // const roles = data?.roles;
  const roleSignature = Array.isArray(roles)
    ? roles.join("|")
    : roles?.toString?.() || "";

  const management = useSubdomainStore((state) => state.subdomain === "management");
  const assignedMenus = useAuthStore((state) => state.menus);
  const menuItems = useMemo(() => {
    if (management) return assignedMenus;
    if (!roleSignature) {
      return [];
    }
    return Menu(roles);
  }, [management, assignedMenus, roleSignature, roles]);

  useEffect(() => {
    if (menuItems.length) {
      localStorage.setItem("menuItems", JSON.stringify(menuItems));
    } else {
      localStorage.removeItem("menuItems");
    }
  }, [menuItems]);

  useEffect(() => {
    const handleScroll = () => {
      if (scrollableNodeRef.current?.scrollTop > 0) {
        setScroll(true);
      } else {
        setScroll(false);
      }
    };
    const node = scrollableNodeRef.current;
    if (node) {
      node.addEventListener("scroll", handleScroll);
    }
    return () => {
      if (node) {
        node.removeEventListener("scroll", handleScroll);
      }
    };
  }, [scrollableNodeRef]);

  const [isSemiDark] = useSemiDark();
  // skin
  const [skin] = useSkin();
  const [isDark] = useDarkMode();
  const [mobileMenu, setMobileMenu] = useMobileMenu();
  // const { user_id, username, roles } = useSelector((state) => state.auth.data);
  return (
    <div
      className={`${className} fixed  top-0 bg-white dark:bg-slate-800 shadow-lg  h-full   w-[248px]`}
    >
      <div className="logo-segment flex justify-between items-center bg-white dark:bg-slate-800 z-[9] h-[85px]  px-4 ">
        <Link to="/">
          <div className="flex items-center space-x-4">
            <div className="logo-icon h-16 w-16">
              {!isDark && !isSemiDark ? (
                <img src={MobileLogo} alt="" />
              ) : (
                <img src={MobileLogoWhite} alt="" />
              )}
            </div>
            <div>
              <span className="text-l font-semibold text-slate-900 dark:text-slate-100">
                hi, {username}
              </span>
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenu(!mobileMenu)}
          className="cursor-pointer text-slate-900 dark:text-white text-2xl"
        >
          <Icon icon="heroicons:x-mark" />
        </button>
      </div>

      <div
        className={`h-[60px]  absolute top-[80px] nav-shadow z-[1] w-full transition-all duration-200 pointer-events-none ${
          scroll ? " opacity-100" : " opacity-0"
        }`}
      ></div>
      <SimpleBar
        className="sidebar-menu px-4"
        style={{ height: "calc(100% - 80px)" }}
        scrollableNodeProps={{ ref: scrollableNodeRef }}
      >
        {menuItems.length > 0 && <Navmenu menus={menuItems} />}
        <div className="bg-slate-900 mb-24 lg:mb-10 mt-24 p-4 relative text-center rounded-2xl text-white">
          <button
            onClick={() => {
              performLogout();
            }}
          >
            <span>Logout</span>
          </button>
        </div>
      </SimpleBar>
    </div>
  );
};

export default MobileMenu;

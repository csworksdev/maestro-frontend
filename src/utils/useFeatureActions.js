import { useAuthStore } from "@/redux/slicers/authSlice";
import { useSubdomainStore } from "@/redux/slicers/subdomainSlice";

export function useFeatureActions(model) {
  const management = useSubdomainStore((state) => state.subdomain === "management");
  const role = useAuthStore((state) => state.data?.roles);
  const scoped = useAuthStore((state) => state.data?.branchScoped);
  const codes = useAuthStore((state) => state.permissionCodes);
  const ready = useAuthStore((state) => state.accessLoaded && !state.accessError);
  const can = (action) => !management || (ready &&
    ((!scoped && role === "Superuser") || codes.includes(`${action}_${model}`)));
  return { management, can, add: can("add"), change: can("change"), delete: can("delete") };
}

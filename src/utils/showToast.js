import Swal from "sweetalert2";

export const showToast = (titleOrOptions, text, icon) => {
  const options = typeof titleOrOptions === "string"
    ? { title: titleOrOptions, text, icon }
    : titleOrOptions;

  return Swal.fire({
    position: "top-end",
    timer: 3000,
    ...options,
    toast: true,
    showConfirmButton: false,
  });
};

export const showLoadingToast = (title, text) => showToast({
  title,
  text,
  timer: 0,
  didOpen: (popup) => {
    if (popup === Swal.getPopup()) Swal.showLoading();
  },
});

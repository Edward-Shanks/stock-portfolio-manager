// GitHub Pages-compatible configuration (100% browser-side, zero localhost/backend URLs).
window.SW_CONFIG = (function () {
  const path = window.location.pathname || "/";
  const idx = path.indexOf("/pages/");
  let basePath = "";
  if (idx >= 0) {
    basePath = path.slice(0, idx);
  } else {
    basePath = path.replace(/\/index\.html$/i, "").replace(/\/404\.html$/i, "").replace(/\/$/, "");
  }
  return {
    MODE: "github-pages-static",
    BASE_PATH: basePath,
    API_BASE: "",
  };
})();

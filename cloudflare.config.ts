import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "dynamic-image-jimmy",
    compatibilityDate: "2026-12-31",
    assets: {
      notFoundHandling: "single-page-application",
    },
  },
});

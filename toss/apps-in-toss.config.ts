import { defineConfig } from "@apps-in-toss/web-framework/config";
export default defineConfig({
  appName: "kkeujeok",
  webView: { pullToRefreshEnabled: false, overScrollMode: "never" },
  navigationBar: { withBackButton: true, withHomeButton: true, theme: "light" },
  permissions: [
    { name: "camera", access: "access" },
    { name: "photos", access: "read" },
    { name: "photos", access: "write" },
  ],
  webBundleDir: "dist",
});

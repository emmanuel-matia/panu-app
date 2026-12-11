import { describe, expect, it } from "vitest";

import { offlineAllowedHost } from "./app-worker";

describe("service hors ligne : adresses autorisées", () => {
  it("autorisé sur le site publié", () => {
    expect(offlineAllowedHost("panu.site")).toBe(true);
    expect(offlineAllowedHost("www.panu.site")).toBe(true);
    expect(offlineAllowedHost("panu-site.lovable.app")).toBe(true);
  });
  it("refusé dans tous les aperçus Lovable", () => {
    expect(offlineAllowedHost("id-preview--92db74c4-36c5-4cfb-bd4b-03cb5ad004a9.lovable.app")).toBe(false);
    expect(offlineAllowedHost("id-preview-3--92db74c4.lovable.app")).toBe(false);
    expect(offlineAllowedHost("preview--panu-site.lovable.app")).toBe(false);
    expect(offlineAllowedHost("project--92db74c4-36c5-4cfb-bd4b-03cb5ad004a9-dev.lovable.app")).toBe(false);
    expect(offlineAllowedHost("abc.lovableproject.com")).toBe(false);
    expect(offlineAllowedHost("x.beta.lovable.dev")).toBe(false);
  });
});
